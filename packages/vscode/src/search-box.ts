/**
 * The search box above the tree. A tree view cannot hold a text field, so the box is a small
 * webview view of its own, first in the SlashDeck container. It only sends what is typed:
 * the matching and the filtering are done by the tree (tree.ts, search.ts).
 *
 * The page runs no remote content: a strict CSP, one inline script with a nonce, and the
 * placeholder text escaped by the extension.
 */
import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';

const t = vscode.l10n.t;

export const SEARCH_VIEW_ID = 'slashdeck.searchBox';

/** Messages from the page. */
type FromPage =
  | { type: 'query'; value: string }
  /** Enter: go to the first result. */
  | { type: 'accept' };

export interface SearchBoxHandlers {
  onQuery(value: string): void;
  onAccept(): void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isMessage(value: unknown): value is FromPage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as { type?: unknown; value?: unknown };
  return (m.type === 'query' && typeof m.value === 'string') || m.type === 'accept';
}

export class SearchBoxProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly handlers: SearchBoxHandlers) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    view.webview.html = this.html();
    this.disposables.push(
      view.webview.onDidReceiveMessage((message: unknown) => {
        if (!isMessage(message)) return;
        if (message.type === 'query') this.handlers.onQuery(message.value.slice(0, 200));
        else this.handlers.onAccept();
      }),
    );
  }

  private html(): string {
    const nonce = randomBytes(16).toString('base64');
    const placeholder = escapeHtml(t('Search: a name, or what you want to do'));
    const label = escapeHtml(t('Search Claude Code commands'));
    return `<!DOCTYPE html>
<html lang="${escapeHtml(vscode.env.language)}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style nonce="${nonce}">
  html, body { margin: 0; padding: 0; background: transparent; overflow: hidden; }
  body { padding: 6px 12px 6px 20px; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); }
  input {
    box-sizing: border-box; width: 100%; padding: 3px 6px; outline: none;
    color: var(--vscode-input-foreground); background: var(--vscode-input-background);
    border: 1px solid var(--vscode-input-border, transparent); border-radius: 2px;
    font: inherit;
  }
  input::placeholder { color: var(--vscode-input-placeholderForeground); }
  input:focus { border-color: var(--vscode-focusBorder); }
</style>
</head>
<body>
<input id="q" type="search" placeholder="${placeholder}" aria-label="${label}" spellcheck="false" autocomplete="off">
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const input = document.getElementById('q');
  const saved = vscode.getState();
  if (saved && typeof saved.value === 'string') input.value = saved.value;
  let timer;
  const send = () => {
    clearTimeout(timer);
    vscode.setState({ value: input.value });
    vscode.postMessage({ type: 'query', value: input.value });
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(send, 150);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { send(); vscode.postMessage({ type: 'accept' }); }
    else if (e.key === 'Escape' && input.value !== '') { input.value = ''; send(); }
  });
  // The page is rebuilt when the view is shown again: restore the filter of the tree.
  send();
</script>
</body>
</html>`;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
