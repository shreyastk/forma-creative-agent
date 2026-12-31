# Forma · A creative chat studio for images and video

[Open the interactive sample](https://shreyastk.github.io/forma-creative-agent/) · [Read the one-page write-up](docs/Product-write-up.pdf)

## Version 1 · The first draft and the next edit

A shop owner has a photograph and a specific edit in mind. “Keep the bottle and soften the light.” Forma keeps the reference, prompt and review decisions in the same chat so the next instruction can be that short.

- Start with a prompt or an editable example. Choose Auto, Image, Video, Audio (sound effects) or 3D (GLB). Set framing, resolution and a preferred video duration where they apply.
- Include one image, video or public HTTPS URL. Reuse an earlier result as a reference in the same conversation.
- See progress, answer questions, review generation requests, stop a task and inspect images or play video in the thread.
- Search local chats, browse results, reopen a previous turn and recover interrupted requests.
- Choose **Animate** to use an image as the starting frame. Edit the motion prompt before sending.
- In **My creations**, compare two images side by side or drag the slider. Use the A and B menus to pick drafts.
- Bookmark a prompt and its settings as a skill. Launch it from **Saved skills** in one click or load the brief for editing. Attachments are excluded.
- Answer the agent through constrained OpenUI clarification and approval cards. Inspect sound effects in the audio player and rotate a 3D result in the browser.
- On the local server, create one owner login for private chat and skill storage. Guest samples stay separate.
- In live mode, verify fal access, select a reasoning model, search generation models by task and check generation costs by chat.

## Version 2 · In priority order

1. **Spending limits.** Enforce a hard budget per project so a series of individually small edits cannot quietly run over budget.
2. **Cross-device accounts and durable media.** Let creators retrieve work on another device after a temporary media URL expires.
3. **Final selections.** Pin one approved result to the original conversation so a collaborator knows which draft to deliver.
4. **Shared skill libraries.** Version campaign settings for a team so a change to a house style can be reviewed before others use it.

## Product decisions and findings

An editable example reduces the effort of writing the first brief. One explicit reference keeps an edit unambiguous. Polling makes an accepted job recoverable after a refresh, at the cost of a short delay. A working agent may be waiting for the user, so the chat switches from progress to a question as soon as an input request arrives. A retry reuses the original request key. A new edit gets its own key and keeps the conversation ID.

The first release targets one creator on one computer. A hosted multi-user service also needs authorization for every artifact, storage retention rules and per-user spending controls. A custom plan editor can wait until the review cards have been tested with real paid generations.

[Sample media credits and prompt](docs/ASSETS.md)

| ![Amber perfume bottle](public/ideas/amber.webp) | ![Car on the coast](public/ideas/coast.webp) | ![Fashion portrait](public/ideas/portrait.webp) | ![Surreal meadow](public/ideas/orbit.webp) |
| --- | --- | --- | --- |
| Product shot | Coastal drive | Fashion editorial | Surreal landscape |

**Verification status.** The local demo and automated tests exercise the pinned fal SDK using a simulated HTTP transport. The live path is implemented and type-checked. During validation fal returned HTTP 403 requiring the AGENT preset. Live generation, editing, pricing and file uploads remain unverified. The browser demo uses bundled images, a five-second clip, a WAV and a GLB. They do not change to match arbitrary instructions.

## Run the free demo

Use Node.js 22.22+ with npm. Tested on Node 24.12.0. Run these commands from the folder containing `package.json`.

```sh
npm ci
npm run demo
```

Open [127.0.0.1:4242](http://127.0.0.1:4242). This command forces demo mode, even if your shell has a fal key. No account, key, database or cloud service is needed after installation. Use Ctrl+C to stop the server before switching modes.

1. Choose **Product shot**. The idea fills the composer. Press Enter to send and Shift+Enter to insert a line break.
2. Refresh after the task is accepted. The chat should reopen with its original result when the task finishes.
3. Choose **Animate** on the image, edit the motion prompt and send. Approve to see a sample sunset clip. Decline to stop.
4. Try “Something bold” in a new chat to see a clarifying question. Choose **Fashion editorial** and continue.
5. Open **My creations** to compare both images or jump to a result. Press Ctrl+K to search prompts.
6. Save an idea with the bookmark button. Start another chat, open **Saved skills** and choose **Run sample**.
7. Select **Audio** and ask for waves rolling onto a beach. Select **3D** for an interactive perfume bottle. Neither format needs a login in demo mode.

The public site has no server. It uses the same SDK adapter with a simulated transport in the browser. Run `npm run build:demo` to generate `dist-sample/` and serve that directory as static files over HTTP. No server, .env file or account data belongs on GitHub Pages. The public walkthrough uses browser storage. Keep sensitive material out of sample prompts.

The demo uses simple phrase matching. An image request of fewer than four words or one containing “ask me” triggers a question. Video requests prompt for approval. Local files stay on the device in demo mode. The server retains at most 200 sample tasks in memory. Completed previews survive restarts in browser history. Start a fresh demo chat if an unfinished example expires.

## Run with fal Agent

Live requests can spend money, including planning. Use an account with Agent access, credits and suitable spending limits. Keep credentials on the server. See the [official SDK quickstart](https://fal.ai/docs/documentation/agent/sdk/quickstart) and [configuration guide](https://fal.ai/docs/documentation/agent/sdk/configuration).

1. Run `npm ci`. Create an [AGENT key in fal](https://fal.ai/dashboard/keys). Keep the key out of chat, browser code and Git.
2. Run `npm run connect` in your terminal. New input is hidden and saved as plain text in the ignored local `.env` file only after validation. Existing credentials are checked in place. To configure manually, copy `.env.example` to `.env` if the file is missing and set `FAL_KEY` beside `package.json`.
3. Run `npm run build` and `npm start`. For development use `npm run dev`. Open [Forma](http://127.0.0.1:4242) and create the local owner account or sign in. A configured key triggers a read-only model lookup once signed in.
4. If you are signed in and Forma is already running with `npm start` or `npm run dev`, choose **Connect fal → Check and connect**. Forma reads the file again. Success opens a separate live history and discards unsent demo input. The dedicated `npm run demo` command always stays offline.
5. **fal live** means fal returned a list of reasoning models. A failed check blocks new live work and uploads. Credits, generation permissions and storage access still need to be checked for the intended task.

| Variable | When needed | Meaning |
| --- | --- | --- |
| `FAL_KEY` | Required for live mode | A fal API key with the AGENT permission preset. A complete `FAL_KEY_ID` and `FAL_KEY_SECRET` pair is also supported. Process credentials override the file. |
| `FAL_UPLOAD_KEY` | Optional | Separate storage credential if the Agent key cannot upload files. A direct HTTPS reference avoids the upload step. |
| `PORT` | Optional | Defaults to 4242. The demo command uses the process environment and ignores the .env file. |

**Live acceptance check, with a budget approved.** Request one square image of a matte blue cup on cream paper. Inspect any proposed plan and approve only the intended job. Confirm an image opens at its original URL. Reload, reference the result, request one lighting change and check the cup stays recognizable. Separately test a short clip and a small JPEG upload only if their costs and permissions are acceptable. The output type is a prompt instruction. Ratio is an SDK preference that a model can constrain.

**Settings and costs.** By default the agent selects media models. For specific tasks you can search the live catalog. Forma sends the chosen endpoint as a preference under text-to-image, text-to-video, image-to-video, sound-effects or image-to-3d. Image edits use automatic routing. Resolution, aspect ratio and video duration are [per-request preferences](https://fal.ai/docs/documentation/agent/sdk/settings) and model support varies. The interface shows a response estimate or settled amount when fal supplies one. **Check chat costs** reads the [generation summary](https://fal.ai/docs/documentation/agent/sdk/media) on demand. It converts nano-USD to USD and separates unpriced requests. It excludes language model usage. Avoid adding a response cost to the chat total.

## Design and recovery

The app is a single-user desktop prototype served over loopback. React renders each turn from a complete snapshot. Express validates a narrow command schema with Zod. The server is the only live SDK client. The static sample uses a browser SDK with a local transport, no real credentials and a same-origin connection policy. `@fal-ai/client@1.11.0-alpha.4` is pinned to the version documented when built.

| File | Responsibility |
| --- | --- |
| `src/main.tsx` | Chat navigation, dialogs, editable examples and the media gallery. |
| `src/Composer.tsx` and `src/Thread.tsx` | Input, uploads, keyboard actions, result cards, approvals and questions. |
| `src/studio.ts` | Save mutations before sending, track one active turn per chat, retry and resume. |
| `shared/types.ts` | Shared commands, snapshots, formats, upload limits and URL checks. |
| `server/agent.ts` | Validate commands, construct SDK inputs, select media and map errors. |
| `server/connection.ts`, `server/setup.ts` and `src/Connection.tsx` | Verify server credentials and show available reasoning models and costs. |
| `src/Compare.tsx` | Compare two saved image drafts and their prompts. |
| `server/api.ts` and `server/index.ts` | HTTP boundary, upload checks, storage, mode selection and static serving. |
| `server/demo.ts` and `src/showcase.ts` | Simulated transport and browser-only walkthrough. |
| `server/account.ts` and `src/Account.tsx` | Single-owner login, session checks and queued private workspace storage. |
| `src/Tools.tsx` | Skills, model catalog and on-demand 3D viewer. |

A follow-up creates a new response in the existing conversation. An answer continues the original response. The browser polls that response every 1.4 seconds in live mode. Stopping calls the cancellation endpoint. Closing a tab only interrupts observation. A remembered change request carries its original idempotency key on retry. Check task status before intentionally resubmitting. Keep successful artifacts when another operation fails. See [responses and recovery](https://fal.ai/docs/documentation/agent/sdk/responses), [questions and approvals](https://fal.ai/docs/documentation/agent/sdk/inputs), [media](https://fal.ai/docs/documentation/agent/sdk/media) and [settings](https://fal.ai/docs/documentation/agent/sdk/settings).

## Limits and privacy

- Use one trusted browser profile and one tab. Guest history is plain browser data. The owner workspace stores chats and skills as local JSON in the ignored `.data/` directory, separately for sample and live mode. Its contents are readable to anyone with filesystem access. A salted scrypt password hash protects login. A 12-hour HttpOnly, SameSite=Strict session ends on logout or server restart. Create the owner on a trusted machine. There is no password recovery. Changing a live account does not create a new local profile. Removing a local chat does not cancel work or delete data held by fal.
- Files are checked for type, a basic signature and the 20 MiB size limit. Supported inputs are JPEG, PNG, WebP, MP4 and WebM. Live mode uploads files to fal storage before creating a task. Paste direct public HTTPS media links only. This server does not fetch an arbitrary user URL. fal must be able to access it.
- Save originals while they are available. The gallery stores links. Browser codec support and provider retention affect playback and availability.
- The server binds to 127.0.0.1 and checks host, origin and active mode. Do not expose this single-account server to the internet. A shared deployment needs multi-user login, per-resource ownership checks, quotas, rate limits and private storage.
- If the port is taken, stop the prior server or choose another `PORT`. A different origin has its own history.

## Checks

```sh
npm test
npm run build
npm start
```

The test suite uses Node's test runner, a local HTTP listener and simulated fal responses. No paid calls occur. The build includes strict TypeScript checks. CI runs tests and both builds on Node 24. The suite covers account isolation, mode restrictions, model routing, uploads, pricing, questions, approvals, cancellation, retry identity and playable media.
