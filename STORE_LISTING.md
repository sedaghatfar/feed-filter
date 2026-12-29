# Chrome Web Store listing draft

## Short description

Pause before social feeds and hide distracting short-form content.

## Detailed description

Feed Filter helps you visit social media more intentionally. After you enable it in its settings, it adds an escalating pause before Reddit, Instagram, Facebook, TikTok, and X; Reddit always uses a four-second pause. Optional daily visit counts stay on your device, reset each day, and are never transmitted.

It also blocks Instagram Reels and YouTube Shorts, hides Facebook Reels and selected Reddit flair, and requires a click before loading Reddit and X images. X videos retain their native playback controls for compatibility.

An optional YouTube filter blurs thumbnails that appear to show revealing clothing, swimwear, nudity, or women’s workout wear. You can reveal each thumbnail with a click.

Feed Filter is independent software and is not affiliated with Reddit, Instagram, Facebook, TikTok, X, or YouTube.

## Privacy disclosure

Feed Filter runs only after you enable it in its settings. If you separately enable daily visit counts, the selected site name and count are stored locally in your Chrome profile to show today's total and calculate the pause. This data resets daily and is not transmitted, sold, or shared. See the public privacy policy URL in the Chrome Web Store listing.

The optional thumbnail filter reads public images from YouTube’s image CDN. Classification runs locally in Chrome, with recent results kept in memory.

## Permission justification

- `storage`: saves your opt-in choice and the optional daily per-site visit counts locally.
- `offscreen`: decodes and classifies YouTube thumbnails in a local extension document when the thumbnail filter is on.
- Site access: changes only the selected social-media sites to provide the pauses and feed/media filters described above.

## Reviewer test instructions

1. Open the extension's settings page and enable Feed Filter plus daily visit counts.
2. Visit `https://www.instagram.com/` twice; observe a three-second pause, then a six-second pause, and the visible daily count. Visit another supported non-Reddit site to confirm its first pause is still three seconds.
3. Visit `https://www.reddit.com/`; observe a fixed four-second pause.
4. Open `https://www.instagram.com/reels/` and a YouTube Shorts URL; each should be blocked.
5. On X, scroll to a video; it should remain responsive and use X's native playback controls.
