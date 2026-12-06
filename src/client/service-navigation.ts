const SERVICE_PROBE_TIMEOUT_MS = 1200;

function isHttpUrl(value: string | null | undefined): value is string {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

export function serviceFallbackUrl(service: { url?: string | null; publicUrl?: string | null }): string | null {
  const candidate = service.publicUrl || service.url;
  return isHttpUrl(candidate) ? candidate : null;
}

export function servicePreferredUrl(service: { internalUrl?: string | null }): string | null {
  return isHttpUrl(service.internalUrl) ? service.internalUrl : null;
}

/**
 * Opens a service in a user-created tab after a short, credential-free LAN reachability attempt.
 * A resolved no-cors request only means that the browser reached the target; it is never a health status.
 */
export async function openServiceWithFallback(
  event: { preventDefault(): void; button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean },
  service: { url?: string | null; publicUrl?: string | null; internalUrl?: string | null },
): Promise<void> {
  const preferred = servicePreferredUrl(service);
  const fallback = serviceFallbackUrl(service);
  if (!preferred || preferred === fallback || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || (event.button !== undefined && event.button !== 0)) return;
  event.preventDefault();

  // Open synchronously so popup blockers do not reject the later navigation. Set
  // opener after obtaining the handle instead of passing noopener as a feature:
  // browsers are allowed to return null for window.open(..., "noopener").
  const popup = window.open("about:blank", "_blank");
  if (popup) {
    try { popup.opener = null; } catch { /* Cross-window isolation may make this readonly. */ }
  }
  const navigate = (target: string | null) => {
    if (!target) return;
    if (popup && !popup.closed) {
      try { popup.location.replace(target); } catch { /* The user closed or isolated the temporary tab. */ }
      return;
    }
    if (!popup) window.location.assign(target);
  };

  // A secure page cannot reliably probe private HTTP targets: browsers block
  // active mixed content (and may apply local-network request restrictions)
  // before the request reaches the service. A user-initiated top-level
  // navigation is allowed, so open the LAN address directly. The detail view
  // exposes the configured fallback for cases where this device is off-LAN.
  if (window.location.protocol === "https:") {
    navigate(preferred);
    return;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), SERVICE_PROBE_TIMEOUT_MS);
  try {
    await fetch(preferred, {
      method: "HEAD",
      mode: "no-cors",
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
    });
    navigate(preferred);
  } catch {
    navigate(fallback || preferred);
  } finally {
    window.clearTimeout(timeout);
  }
}
