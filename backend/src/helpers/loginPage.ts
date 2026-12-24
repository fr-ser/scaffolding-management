import express from "express";

/**
 * The page behind the login prompt of the browser, which shows it once the prompt is cancelled.
 * Chrome on Android also cancels the prompt when the user switches to another app, e.g. a password manager.
 * So the page reloads when it becomes visible again, which opens a new prompt.
 * It does not reload right away, as the user could not leave the prompt then.
 * The font size and the button color are those of the web interface.
 */
export function getLoginPage(message: string): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Anmeldung</title>
<style>
body { font: 14px system-ui, sans-serif; text-align: center; margin: 4rem 1rem }
button { font: inherit; padding: 10px 20px; color: white; background: #10b981; border: 0; border-radius: 6px }
</style>
</head>
<body>
<p>${message}</p>
<button onclick="location.reload()">Neu laden</button>
<script>
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") location.reload();
});
</script>
</body>
</html>
`;
}

const LOGIN_REQUIRED_PAGE = getLoginPage(
  "Bitte melden Sie sich an. Laden Sie die Seite neu, um die Anmeldung zu öffnen.",
);

/**
 * The body of a 401 response: the login page for page loads of a browser, otherwise nothing.
 * Most requests without a login come from bots, which do not send this header and need no page.
 */
export function getUnauthorizedResponse(req: express.Request): string {
  return req.headers["sec-fetch-mode"] === "navigate" ? LOGIN_REQUIRED_PAGE : "";
}
