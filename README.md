# Feed Filter Chrome Extension

This extension does six things:

- Adds configurable pause screens and full-site blocking for Reddit, Instagram, Facebook, TikTok, X, and YouTube.
- Blocks the Instagram Reels feed page at `instagram.com/reels/` while still allowing direct reel links
- Blocks YouTube Shorts pages, hides Shorts links and rows, and offers optional Search-only mode and thumbnail blurring on `youtube.com`
- Hides Facebook Reels blocks/links on `facebook.com`
- Hides Reddit posts tagged `fanart` or `cosplay`
- Replaces Reddit and X post images with a placeholder until the user clicks to load them

## Install in Chrome (Developer Mode)

1. Open `chrome://extensions`
2. Enable **Developer mode** (top-right)
3. Click **Load unpacked**
4. Select this extension's folder.

## Site settings

Click the Feed Filter toolbar icon or open **Extension options** in Chrome. Enable Feed Filter, then choose the controls you want for each site and save. Changes apply when you open or reload the site.

- **Pause** shows a countdown before opening the site. Leave the starting delay blank to use the site's default. The maximum applies to the first visit as well.
- **Feed filters** can be checked individually and used with or without a pause.
- **Block site** opens a Feed Filter block screen for the entire site and takes priority over its other settings.

Under **Reddit**, enable **Block Reddit feeds** to block Home, Popular, All, custom feeds, and subreddit feeds. Reddit search and direct discussion links stay accessible. Add subreddit names or Reddit links to **Allowed subreddits** to keep their feeds available. **Blocked subreddits** blocks both feeds and discussion links from those communities and takes priority over the allowlist. The blocklist also works with feed blocking off.

Reddit's default starting delay is 4 seconds. The other sites start at 3 seconds. YouTube initially has its Shorts filters enabled and Pause unchecked.

Under **YouTube**, enable **Search-only mode** to hide the Home feed, related videos, and recommendations in the player. Use YouTube’s search bar or Subscriptions to find videos, or open a direct video link.

Under **YouTube**, check **Blur thumbnails with revealing clothing** to flag thumbnails showing lingerie, nudity, swimwear, low-cut or revealing outfits, or women in workout clothes. A bundled model checks thumbnails on your device. Click **Reveal thumbnail** to see any blurred image. Clothing classifications can miss some matches or blur ordinary images.

At the bottom of Settings, **Maximum delay** defaults to 26 seconds and can be set from 1 to 26 seconds. With **Count visits to paused sites** enabled, each site starts at its starting delay each day and adds **Increase per revisit** on each return to that site, up to the maximum. The increase defaults to 3 seconds, so a 3-second starting delay gives 3, 6, and 9 seconds across three visits. Set the increase to 0 to keep the delay fixed while counting visits. With daily counts off, each visit uses the starting delay capped at the maximum.

## Active hours

Use the **Active Hours** tab to select the days and local times when Feed Filter applies blocks, pauses, and feed filters. Every day is active all day by default. The start and end minutes are included. An end time earlier than the start runs into the morning after each selected day. You can deselect a saved active day on a different day of the week. The schedule is checked when you open or reload a supported site, and only visits during active hours can count toward pause delays.

## Notes

- It works on dynamically loaded content (infinite scroll) using mutation observers.
- Feed Filter starts only after it is enabled from the extension settings page. Daily visit counts are a separate opt-in.
- The social-site pause runs at `document_start`. Its screen shows the current site's daily visit number and the total number of selected-site visits; both reset automatically on the next local calendar day. Daily counts are opt-in and can be cleared from the extension settings page.
- The Instagram blocker only blocks the `/reels/` feed route, not direct `/reel/...` links.
- The YouTube blocker hides Shorts links and rows as they appear and blocks direct `/shorts/...` pages.
- The Reddit tag blocker hides posts whose flair/tag text includes `fanart` or `cosplay`.
- The Reddit/X image blocker runs at `document_start` so images can be deferred before they finish loading. X videos keep their native playback controls for compatibility.
- If Facebook/Reddit/X changes their HTML structure, selectors may need small updates.
