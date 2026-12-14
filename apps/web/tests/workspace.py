"""Browser regression coverage with contract-shaped fixtures and no external services."""

import base64
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

ORIGIN = os.environ.get("WEB_TEST_ORIGIN", "http://127.0.0.1:5173")
VIEWPORTS = [
    (320, 568), (360, 800), (375, 812), (390, 844), (393, 852), (412, 915),
    (430, 932), (844, 390), (768, 1024), (820, 1180), (1024, 1366),
    (1280, 720), (1366, 768), (1440, 900), (1536, 864), (1920, 1080),
]
CONVERSATION_ID = "a" * 24
PASSAGE = {
    "id": "b" * 24, "editionId": "c" * 24, "title": "Reader test edition",
    "language": "en", "page": 1, "text": "A sample passage about water for UI testing.",
}
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLkQAAAAASUVORK5CYII="
)


def exercise(browser):
    context = browser.new_context(viewport={"width": 390, "height": 844})
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    profile = {"name": "Test Reader", "email": "reader@example.org", "role": "user",
               "preferredLanguage": "en"}
    conversation = {"id": CONVERSATION_ID, "title": "", "turns": []}
    branched = {}
    shared = {}
    imported = {}
    share_token = "x" * 43
    signed_in = False
    google_enabled = False
    account_switched = False
    switched_chat_requests = 0
    bookmark = False
    fail_next_chat = True
    media_uploads = 0

    def api(route):
        nonlocal signed_in, bookmark, fail_next_chat, media_uploads, switched_chat_requests
        request = route.request
        path = urlsplit(request.url).path.removeprefix("/api/v1")
        method = request.method

        def reply(data=None):
            route.fulfill(json={"success": True, "data": data})

        def fail(status, message):
            route.fulfill(status=status, json={
                "success": False, "error": {"code": "fixture", "message": message}
            })

        if path == "/health":
            reply({"service": "atharv-mitra", "status": "ok"})
        elif path == "/auth/refresh":
            if signed_in:
                reply({"accessToken": "different-account-token" if account_switched else "fixture-token"})
            else:
                fail(401, "Sign in first")
        elif path == "/auth/google/challenge":
            if google_enabled:
                reply({"clientId": "fixture.apps.googleusercontent.com", "nonce": "fixture-nonce"})
            else:
                fail(404, "Google sign-in is unavailable.")
        elif path == "/auth/google":
            assert request.post_data_json == {"credential": "fixture-google-token"}
            signed_in = True
            reply({"accessToken": "fixture-token"})
        elif path == "/auth/register":
            assert request.post_data_json["name"] == profile["name"]
            reply(profile)
        elif path == "/auth/login":
            signed_in = True
            reply({"accessToken": "fixture-token"})
        elif path == "/auth/logout":
            signed_in = False
            reply()
        elif path == "/auth/forgot-password":
            assert request.post_data_json == {"email": profile["email"]}
            reply()
        elif path == "/users/me":
            if method == "PATCH":
                profile.update(request.post_data_json)
            reply(profile)
        elif path == "/chat":
            if account_switched:
                switched_chat_requests += 1
                fail(401, "Session changed")
                return
            if fail_next_chat:
                fail_next_chat = False
                fail(503, "The knowledge service is temporarily unavailable.")
                return
            body = request.post_data_json
            text = body["text"]
            conversation["title"] = conversation["title"] or text
            turn = {"id": "d" * 24, "text": text, "language": body["language"],
                    "answer": "**The fixture cites the edition below.**\n\n[Blocked link](javascript:alert%281%29)\n\n<img src=\"/unexpected.png\">",
                    "kind": "assisted", "sources": [PASSAGE]}
            conversation["turns"].append(turn)
            reply({**turn, "conversationId": CONVERSATION_ID, "messageId": turn["id"]})
        elif path == "/conversations/" + CONVERSATION_ID + "/share":
            if method == "POST":
                shared.update(token=share_token, expiresAt="2099-02-01T00:00:00.000Z",
                              title=conversation["title"], turns=[dict(turn) for turn in conversation["turns"]])
            elif method == "DELETE":
                shared.clear()
                reply()
                return
            reply({"token": shared["token"], "expiresAt": shared["expiresAt"]} if shared else None)
        elif path == "/shared-chats/" + share_token:
            if shared:
                reply({"title": shared["title"], "turns": shared["turns"]})
            else:
                fail(404, "Link unavailable")
        elif path == "/conversations/import/" + share_token:
            assert signed_in
            imported.update(id="f" * 24, title=shared["title"], turns=shared["turns"])
            reply({"id": imported["id"], "title": imported["title"]})
        elif imported and path == "/conversations/" + imported["id"]:
            reply(imported)
        elif path == "/conversations":
            reply([{"id": CONVERSATION_ID, "title": conversation["title"]}]
                  if conversation["turns"] else [])
        elif path.startswith("/conversations/" + CONVERSATION_ID + "/turns/") and path.endswith("/branch") and method == "POST":
            original = conversation["turns"][0]
            assert path.endswith("/" + original["id"] + "/branch")
            branched.update(id="b" * 24, title="Branch: " + conversation["title"],
                            turns=[{**original, "id": "c" * 24}])
            reply({"id": branched["id"], "title": branched["title"]})
        elif branched and path == "/conversations/" + branched["id"]:
            reply(branched)
        elif path.startswith("/conversations/" + CONVERSATION_ID + "/turns/") and method == "PATCH":
            original = conversation["turns"][0]
            assert path.endswith("/" + original["id"])
            edited = request.post_data_json["text"]
            retry = edited == original["text"]
            turn = {**original, "id": ("f" if retry else "e") * 24, "text": edited,
                    "answer": "This answer was regenerated." if retry else "The edited question was answered."}
            conversation["turns"][0] = turn
            reply({**turn, "conversationId": CONVERSATION_ID, "messageId": turn["id"]})
        elif path == "/conversations/" + CONVERSATION_ID:
            if method == "PATCH":
                conversation["title"] = request.post_data_json["title"]
                reply(conversation)
            elif method == "DELETE":
                conversation.update(title="", turns=[])
                reply()
            else:
                reply(conversation)
        elif path == "/feedback":
            conversation["turns"][0]["rating"] = request.post_data_json["rating"]
            reply()
        elif path == "/library/bookmarks":
            if method == "POST":
                bookmark = True
                reply()
            else:
                reply([PASSAGE] if bookmark else [])
        elif path == "/library/bookmarks/" + PASSAGE["id"]:
            bookmark = False
            reply()
        elif path == "/library/search":
            reply([PASSAGE] if "q=water" in request.url else [])
        elif path == "/media/status":
            reply({"vision": True, "transcription": False, "speech": False, "provider": "OpenAI"})
        elif path.startswith("/vision/"):
            assert request.headers["x-media-consent"] == "true"
            media_uploads += 1
            fail(503, "Image analysis is temporarily unavailable.")
        else:
            raise AssertionError(f"Unexpected request {method} {path}")

    context.route("**/api/v1/**", api)
    screenshot_dir = os.environ.get("WEB_TEST_SCREENSHOTS")

    def capture(name):
        if screenshot_dir:
            folder = Path(screenshot_dir)
            folder.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=folder / f"{name}.png", animations="disabled")

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def navigate(name):
        if page.viewport_size["width"] <= 760:
            button("Menu").click()
        page.get_by_role("navigation", name="Reader workspace").get_by_role(
            "button", name=name, exact=True
        ).click()

    page.goto(ORIGIN)
    expect(page.get_by_role("heading", name="Ayurvedic wisdom for everyday wellbeing")).to_be_visible()
    expect(page.locator(".landing-art img")).to_have_attribute("src", "/art/banyan.webp")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    for row in page.locator(".modeGrid a").all():
        icon, heading, body = [row.locator(selector).bounding_box() for selector in (".modeIcon", "h3", "p")]
        assert heading["x"] >= icon["x"] + icon["width"]
        assert body["y"] >= heading["y"] + heading["height"]
    capture("mobile-landing")
    page.set_viewport_size({"width": 1440, "height": 900})
    capture("desktop-landing")
    page.set_viewport_size({"width": 390, "height": 844})
    page.get_by_role("link", name="Start exploring").click()
    expect(page.get_by_role("heading", name="Reader sign in")).to_be_visible(timeout=20000)
    capture("mobile-sign-in")
    page.get_by_role("link", name="Forgot password?").click()
    page.get_by_role("dialog").get_by_label("Email address").fill(profile["email"])
    button("Send reset link").click()
    expect(page.get_by_text("check its inbox", exact=False)).to_be_visible()
    page.keyboard.press("Escape")
    button("Create an account").click()
    page.get_by_label("Name", exact=True).fill(profile["name"])
    page.get_by_label("Email", exact=True).fill(profile["email"])
    page.get_by_label("Password", exact=True).fill("fixture-password")
    button("Create account").click()
    expect(page.get_by_role("heading", name="Ayurveda for everyday wellbeing")).to_be_visible()
    expect(page.get_by_label("Chat actions")).to_have_count(0)
    expect(button("New chat")).to_have_count(0)
    capture("mobile-chat")
    mobile_composer = page.locator(".rd-composer")
    compact_height = mobile_composer.bounding_box()["height"]
    page.locator("#reader-question").click()
    expect(button("Send")).to_be_visible()
    assert mobile_composer.bounding_box()["height"] > compact_height
    capture("mobile-composer-focused")
    button("Voice conversation").click()
    expect(page.get_by_label("Question or transcript")).to_be_visible()
    page.go_back()
    expect(button("Voice conversation")).to_be_visible()
    button("Menu").click()
    drawer = page.get_by_role("dialog", name="Reader navigation")
    top_item = drawer.get_by_role("button", name="Chat", exact=True).bounding_box()
    assert top_item and top_item["y"] < 250, top_item
    capture("mobile-navigation")
    page.keyboard.press("Escape")
    expect(button("Menu")).to_be_focused()

    for width, height in VIEWPORTS:
        page.set_viewport_size({"width": width, "height": height})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, height)
        bounds = page.locator("#reader-question").bounding_box()
        assert bounds and bounds["y"] + bounds["height"] <= height + 1, (width, height, bounds)

    page.set_viewport_size({"width": 1440, "height": 900})
    capture("desktop-chat")
    page.get_by_role("heading", name="Ayurveda for everyday wellbeing").click()
    toggle = button("Hide navigation")
    expect(toggle.locator("img")).to_have_css("opacity", "1")
    toggle.hover()
    expect(toggle.locator("img")).to_have_css("opacity", "0")
    expect(toggle.locator("svg")).to_have_css("opacity", "1")
    toggle.click()
    expect(button("Show navigation")).to_be_visible()
    expect(page.locator("#reader-sidebar .rd-identity strong")).to_have_text(profile["name"])
    expect(page.locator("#reader-sidebar .rd-identity strong")).to_be_visible()
    expect(button("Knowledge library")).to_be_visible()
    assert page.locator("#reader-sidebar").bounding_box()["width"] == 64
    button("Show navigation").click()
    draft = page.get_by_label("Your question")
    expect(button("Send")).to_be_hidden()
    draft.click()
    expect(button("Send")).to_be_visible()
    assert draft.evaluate("(input) => getComputedStyle(input).outlineStyle") == "none"
    assert draft.evaluate("(input) => getComputedStyle(input.form).outlineStyle") == "none"
    draft.fill("Tell me about water")
    draft.press("Shift+Enter")
    expect(draft).to_have_value("Tell me about water\n")
    draft.press("Enter")
    expect(page.get_by_role("alert")).to_contain_text("temporarily unavailable")
    expect(draft).to_have_value("Tell me about water\n")
    button("Send").click()
    expect(page.get_by_text("Answer received.")).to_be_visible()
    expect(page).to_have_url(f"{ORIGIN}/#reader/chat/{CONVERSATION_ID}")
    page.get_by_text("Sources (1)", exact=True).click()
    button("View passage").click()
    expect(page.get_by_role("dialog", name=PASSAGE["title"])).to_be_visible()
    capture("desktop-source")
    page.keyboard.press("Escape")
    expect(button("View passage")).to_be_focused()
    button("Bookmark passage").click()
    expect(button("Remove bookmark")).to_be_visible()
    button("Yes").click()
    expect(page.get_by_text("Feedback saved.")).to_be_visible()
    page.evaluate("sessionStorage.setItem('pause-workspace-fixture', '1')")
    page.add_init_script(f"""(() => {{
        if (!sessionStorage.getItem('pause-workspace-fixture')) return;
        sessionStorage.removeItem('pause-workspace-fixture');
        window.resumeWorkspaceFixture = {{}};
        const gates = new Map([
            ['/api/v1/auth/refresh', new Promise(resolve => {{
                window.resumeWorkspaceFixture.session = resolve;
            }})],
            ['/api/v1/conversations/{CONVERSATION_ID}', new Promise(resolve => {{
                window.resumeWorkspaceFixture.detail = resolve;
            }})],
        ]);
        const fetch = window.fetch.bind(window);
        window.fetch = async (url, options) => {{
            await gates.get(new URL(url, location.href).pathname);
            return fetch(url, options);
        }};
    }})()""")
    page.reload()
    expect(page.get_by_role("status").filter(has_text="Opening your workspace")).to_be_visible()
    expect(page.locator("#workspace")).to_have_class("workspace-main")
    expect(page.locator(".topbar, footer")).to_have_count(0)
    expect(page.locator("#workspace")).to_have_js_property("offsetHeight", page.viewport_size["height"])
    page.evaluate("window.resumeWorkspaceFixture.session()")
    expect(page.get_by_role("status").filter(has_text="Loading conversation")).to_be_visible()
    expect(page.get_by_role("heading", name="Ayurveda for everyday wellbeing")).to_have_count(0)
    expect(page.locator("#reader-question")).to_have_attribute("readonly", "")
    composer_before = page.locator(".rd-composer-dock").bounding_box()
    page.evaluate("window.resumeWorkspaceFixture.detail()")
    expect(page.locator(".rd-answer strong")).to_have_text("The fixture cites the edition below.", timeout=20000)
    assert page.locator(".rd-composer-dock").bounding_box() == composer_before
    expect(page.locator(".rd-answer img, .rd-answer a")).to_have_count(0)

    context.grant_permissions(["clipboard-read", "clipboard-write"])
    button("Copy prompt").click()
    expect(page.locator(".rd-event-notice").filter(has_text="Prompt copied.")).to_be_visible()
    assert page.evaluate("navigator.clipboard.readText()") == "Tell me about water"
    button("Copy answer").click()
    expect(page.locator(".rd-event-notice").filter(has_text="Answer copied.")).to_be_visible()
    assert "The fixture cites the edition below." in page.evaluate("navigator.clipboard.readText()")
    page.get_by_label("Chat actions").click()
    menu = page.locator(".rd-chat-menu-panel")
    expect(menu.get_by_role("button", name="New chat")).to_be_visible()
    expect(menu.get_by_role("button", name="Delete chat")).to_be_visible()
    menu.get_by_role("button", name="Find in chat").click()
    page.get_by_role("searchbox", name="Find in chat").fill("water")
    expect(page.locator(".rd-find-bar")).to_contain_text("1 / 1")
    expect(page.locator(".rd-turn[data-find-match=true]")).to_have_count(1)
    page.locator(".rd-find-bar").get_by_role("button", name="Close").click()
    page.evaluate("""() => {
        Object.defineProperty(navigator, "share", {
            configurable: true,
            value: async (data) => { window.testSharedLink = data.url; }
        });
        Object.defineProperty(navigator, "canShare", {value: () => true});
    }""")
    page.get_by_label("Chat actions").click()
    menu.get_by_role("button", name="Share").click()
    dialog = page.get_by_role("dialog", name="Share conversation")
    expect(dialog).to_be_visible()
    assert not shared
    dialog.get_by_role("button", name="Create share link").click()
    dialog.get_by_role("button", name="Copy link").click()
    expect(dialog.get_by_text("Link copied.")).to_be_visible()
    shared_url = page.evaluate("navigator.clipboard.readText()")
    assert shared_url.endswith("#shared/" + share_token)
    dialog.get_by_role("button", name="Share via…").click()
    assert page.evaluate("window.testSharedLink") == shared_url
    page.evaluate("Object.defineProperty(navigator, 'share', {value: undefined})")
    recipient = context.new_page()
    signed_in = False
    recipient.goto(shared_url)
    expect(recipient.get_by_role("link", name="Sign in to continue")).to_be_visible()
    expect(recipient.get_by_role("heading", name="Tell me about water", level=1)).to_be_visible()
    recipient.get_by_role("link", name="Sign in to continue").click()
    expect(recipient.get_by_role("heading", name="Reader sign in")).to_be_visible()
    recipient.get_by_label("Email", exact=True).fill(profile["email"])
    recipient.get_by_label("Password", exact=True).fill("fixture-password")
    recipient.get_by_role("button", name="Sign in", exact=True).click()
    recipient.get_by_role("button", name="Continue in my account").click()
    expect(recipient).to_have_url(f"{ORIGIN}/#reader/chat/{'f' * 24}")
    expect(recipient.locator(".rd-turn")).to_have_count(1)
    dialog.get_by_role("button", name="Revoke link").click()
    expect(dialog.get_by_text("Link revoked.")).to_be_visible()
    recipient.goto(shared_url)
    expect(recipient.get_by_role("alert")).to_contain_text("unavailable")
    recipient.close()
    dialog.get_by_role("button", name="Close sharing").click()
    page.get_by_label("Answer actions").click()
    answer_menu = page.locator(".rd-answer-menu .rd-chat-menu-panel")
    expect(answer_menu.get_by_role("button", name="Branch in new chat")).to_be_visible()
    expect(answer_menu.get_by_role("button", name="Retry")).to_be_enabled()
    expect(answer_menu.get_by_role("link", name="Search the web")).to_have_attribute("href", "https://www.google.com/search?q=Tell%20me%20about%20water")
    answer_menu.get_by_role("button", name="Branch in new chat").click()
    expect(page.get_by_role("heading", name="Branch: Tell me about water")).to_be_visible()
    expect(page.locator(".rd-turn")).to_have_count(1)
    page.go_back()
    expect(page.get_by_role("heading", name="Tell me about water", exact=True, level=2)).to_be_visible()
    page.evaluate("""() => {
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
            speak(utterance) { window.testSpeech = utterance.text; },
            cancel() { window.testSpeech = null; }
        }});
    }""")
    button("Read aloud").click()
    expect(button("Stop reading")).to_be_visible()
    assert "The fixture cites" in page.evaluate("window.testSpeech")
    button("Stop reading").click()
    assert page.evaluate("window.testSpeech") is None
    for width, height in [(390, 844), (1440, 900)]:
        page.set_viewport_size({"width": width, "height": height})
        button("Share conversation").click()
        answer_share = page.get_by_role("dialog", name="Share conversation")
        expect(answer_share).to_be_visible()
        answer_share.get_by_role("button", name="Create share link").click()
        answer_share.get_by_role("button", name="Copy link").click()
        expect(answer_share.get_by_text("Link copied.")).to_be_visible()
        assert page.evaluate("navigator.clipboard.readText()") == shared_url
        answer_share.get_by_role("button", name="Revoke link").click()
        expect(answer_share.get_by_text("Link revoked.")).to_be_visible()
        answer_share.get_by_role("button", name="Close sharing").click()
    button("No").click()
    expect(button("No")).to_have_attribute("aria-pressed", "true")
    page.get_by_label("Answer actions").click()
    answer_menu.get_by_role("button", name="Retry").click()
    expect(page.get_by_text("This answer was regenerated.")).to_be_visible()
    expect(page.locator(".rd-turn")).to_have_count(1)
    button("Edit prompt").click()
    editor = page.get_by_role("dialog", name="Edit message")
    expect(editor).to_be_visible()
    page.set_viewport_size({"width": 390, "height": 844})
    assert editor.bounding_box()["height"] == 844
    page.set_viewport_size({"width": 1440, "height": 900})
    assert editor.bounding_box()["width"] < 700
    expect(page.get_by_role("textbox", name="Edit prompt", exact=True)).to_have_value("Tell me about water")
    expect(page.get_by_label("Ask a follow-up")).to_have_value("")
    page.get_by_role("textbox", name="Edit prompt", exact=True).fill("How is water described?")
    button("Save and regenerate").click()
    expect(page.get_by_text("The edited question was answered.")).to_be_visible()
    expect(page.locator(".rd-turn")).to_have_count(1)
    page.reload()
    expect(page.get_by_role("heading", name="How is water described?")).to_be_visible()
    page.get_by_label("Ask a follow-up").fill("Keep this draft")
    button("Image").click()
    expect(page.get_by_role("heading", name="Describe an image")).to_be_visible()
    files = page.get_by_label("Choose an image")
    files.set_input_files({"name": "bad.txt", "mimeType": "text/plain", "buffer": b"wrong type"})
    expect(page.get_by_role("alert")).to_be_visible()
    files.set_input_files({"name": "tiny.png", "mimeType": "image/png", "buffer": PNG})
    expect(page.get_by_role("img", name="Selected image preview")).to_be_visible()
    expect(button("Describe image")).to_be_disabled()
    page.get_by_role("checkbox").check()
    button("Describe image").click()
    expect(page.get_by_role("alert")).to_contain_text("temporarily unavailable")
    assert media_uploads == 1
    button("Remove image").click()
    expect(page.get_by_role("img", name="Selected image preview")).to_have_count(0)
    capture("desktop-image")
    page.go_back()
    expect(page.get_by_label("Ask a follow-up")).to_have_value("Keep this draft")
    button("Voice").click()
    expect(page.get_by_text("Speech transcription is unavailable", exact=False)).to_be_visible()
    expect(page.get_by_label("Question or transcript")).to_be_editable()
    capture("desktop-voice")

    navigate("History")
    page.get_by_role("searchbox", name="Search chats").fill("missing")
    expect(page.get_by_text("No conversations match your search.")).to_be_visible()
    page.get_by_role("searchbox", name="Search chats").fill("water")
    button("Rename Tell me about water").click()
    page.get_by_label("Conversation title").fill("Water study")
    button("Save title").click()
    button("Water study").click()
    expect(page.get_by_role("heading", name="Water study")).to_be_visible()
    expect(page.get_by_label("Ask a follow-up")).to_have_value("Keep this draft")
    navigate("Saved passages")
    expect(page.locator(".rd-passage-heading:visible").get_by_text(PASSAGE["title"], exact=True)).to_be_visible()
    button("Remove bookmark").click()
    expect(page.get_by_text("Keep a passage", exact=False)).to_be_visible()
    navigate("Knowledge library")
    page.get_by_label("Search source passages").fill("water")
    button("Search").click()
    expect(page.locator(".rd-passage-heading:visible").get_by_text(PASSAGE["title"], exact=True)).to_be_visible()
    capture("desktop-library")

    navigate("Settings")
    button("Switch to dark mode").click()
    expect(button("Switch to light mode")).to_be_visible()
    button("Switch to light mode").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "light")
    button("Switch to dark mode").click()
    page.get_by_label("Answer language").select_option("hi")
    button("Save changes").click()
    expect(page.get_by_text("Reader settings saved.")).to_be_visible()
    capture("desktop-settings")
    page.set_viewport_size({"width": 390, "height": 844})
    capture("mobile-settings")
    page.goto(ORIGIN)
    expect(page.get_by_label("आपका प्रश्न")).to_be_visible()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    page.set_viewport_size({"width": 390, "height": 844})
    capture("mobile-chat-dark-hindi")
    navigate("History")
    button("Menu").click()
    button("Delete recent chat: Water study").click()
    expect(page.get_by_role("dialog", name="Delete this conversation?")).to_be_visible()
    button("Delete conversation").click()
    notice = page.locator(".rd-event-notice").filter(has_text="Conversation deleted.")
    expect(notice).to_be_visible()
    expect(notice).to_have_css("position", "fixed")
    expect(notice).to_have_count(0, timeout=6000)
    button("Menu").click()
    button("Sign out").click()
    expect(page.get_by_role("heading", name="Reader sign in")).to_be_visible()
    google_enabled = True
    context.route("https://accounts.google.com/gsi/client", lambda route: route.fulfill(
        content_type="application/javascript",
        body="""
            window.google = {accounts: {id: {
                initialize(options) {
                    if (options.nonce !== "fixture-nonce") throw new Error("Missing nonce");
                    this.callback = options.callback;
                },
                renderButton(container, options) {
                    const button = document.createElement("button");
                    button.textContent = "Continue with Google";
                    button.dataset.googleTheme = options.theme;
                    button.onclick = () => this.callback({credential: "fixture-google-token"});
                    container.appendChild(button);
                }
            }}};
        """,
    ))
    page.reload()
    expect(button("Continue with Google")).to_have_attribute("data-google-theme", "outline_dark")
    button("Switch to light mode").click()
    expect(button("Continue with Google")).to_have_attribute("data-google-theme", "outline")
    button("Continue with Google").click()
    expect(page.locator("#reader-question")).to_be_visible()
    account_switched = True
    page.locator("#reader-question").fill("Private draft")
    page.locator(".rd-composer-send").click()
    expect(page.get_by_role("heading", name="Reader sign in")).to_be_visible()
    expect(page.get_by_text("The account changed in another tab.", exact=False)).to_be_visible()
    assert switched_chat_requests == 1
    assert not errors, errors
    context.close()
    print(f"PASS workspace regression and layout checks at {len(VIEWPORTS)} viewport sizes")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        executable = os.environ.get("WEB_TEST_BROWSER")
        browser = playwright.chromium.launch(executable_path=executable, args=["--disable-gpu"])
        exercise(browser)
        browser.close()
