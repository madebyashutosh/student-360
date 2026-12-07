export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/** Copies text, falling back to a hidden textarea where the async Clipboard API is unavailable. Resolves false on failure. */
export async function copyText(text: string, clipboard?: ClipboardLike | null): Promise<boolean> {
  const api = clipboard === undefined ? (typeof navigator === "undefined" ? null : navigator.clipboard) : clipboard;
  if (api?.writeText) {
    try {
      await api.writeText(text);
      return true;
    } catch {
      // fall through to the legacy path
    }
  }
  if (typeof document === "undefined") return false;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
