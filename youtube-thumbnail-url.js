function normalizeYouTubeThumbnailUrl(value) {
  if (typeof value !== "string") {
    return null;
  }

  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" || url.port || url.username || url.password ||
      !/^i\d*\.ytimg\.com$/.test(url.hostname) ||
      !/^\/(?:vi|vi_webp|vi_avif)\/[\w-]{11}\/[\w-]+\.(?:jpe?g|webp|avif)$/i.test(url.pathname)
    ) {
      return null;
    }
    return url.origin + url.pathname;
  } catch {
    return null;
  }
}
