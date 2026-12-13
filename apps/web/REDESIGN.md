# Frontend redesign

## Audit and implementation order

| Priority | Finding                                                                                         | Change                                                                                                                                             |
| -------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1       | Returning readers reached the introduction before the workspace.                                | Restore the web session at entry and open chat immediately on native.                                                                              |
| P1       | Web sections had no shareable route, and the composer scrolled away in long chats.              | Add hash navigation, reloadable conversation links, an independent transcript and a fixed composer area.                                           |
| P1       | The sidebar had no phone drawer, and keyboard send did not account for Hindi input composition. | Use a modal navigation drawer, restore focus, and respect IME composition and multiline input.                                                     |
| P2       | History was difficult to scan and switching conversations discarded drafts.                     | List recent chats, add title search and keep drafts in memory per conversation.                                                                    |
| P2       | Citations and account recovery took readers out of their task.                                  | Add source previews, copying, and recovery focus behavior.                                                                                         |
| P3       | Reader views used competing type scales, colors and navigation patterns.                        | Share a restrained indigo and gold palette, give the workspace a distinct reading layout, and keep the existing banyan artwork on the public page. |

The browser redesign uses Lucide for controls. React Markdown and remark-gfm render supported answer formatting in a lazy-loaded component. Generated HTML, images and unsupported URLs are excluded. Extractive answers retain their plain text presentation.

## Verification

Run `pnpm dev:web` and then `python apps/web/tests/workspace.py` from the repository root with Python Playwright installed. The test uses fixtures at the browser boundary. It registers no production accounts. Set `WEB_TEST_BROWSER` for an installed Chromium executable and `WEB_TEST_SCREENSHOTS` to collect screenshots. See [the existing test setup](../../docs/TESTING.md) for a separate integration run against a disposable database.

Run `pnpm build:vercel` to package the web deployment. Run `pnpm --filter @atharv/mobile exec expo export --platform all --max-workers 2` to package Android and iOS bundles. Native camera, audio, keyboard and navigation gestures require a device or emulator.

## Existing service dependencies

- Chat uses a single JSON response. Streaming, stop, regenerate and idempotent retries would require backend support.
- Media transcription, description and narration depend on provider availability and permission. Image observation is a dedicated consented request and does not attach an image to the text chat API.
- Passage citations expose edition title, PDF page, language and excerpt. Direct edition URLs and verified verse metadata are unavailable in the current passage contract.
- Published search and answers require approved, indexed editions. Account email, real data persistence and administrator functions require the configured services and appropriate roles.
- Web Hindi copy covers the primary chat interface. Other existing web views still contain English labels.
