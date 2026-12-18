# ClipDock

A personal, mobile-friendly video downloader. Paste a link, a formatted script, or Markdown links. Review the proposed filenames and save one clip or a ZIP. The website and media server run together.

## Publish from GitHub

1. Extract the ZIP. Upload the **contents** of the extracted folder to a private GitHub repository. The root should show `Dockerfile`, `package.json`, `index.html`, `app`, and `server`.
2. In [Railway](https://railway.com/), create a project from your GitHub repository. The included Dockerfile builds the website and installs Node.js, Python, yt-dlp, and FFmpeg. A Docker host with HTTPS and enough temporary storage also works. Standard GitHub Pages and static-only hosting cannot run the media server.
3. ClipDock opens without a login. Anyone who can reach a public deployment can use its download service and consume hosting resources. The old CLIPDOCK_PASSWORD setting is ignored.
4. Deploy and generate an HTTPS domain in the service's networking settings. If asked for a target port, use the port reported in the startup log. The default is 3000. Hosting, build time and traffic may incur charges.
5. Open the HTTPS URL on your phone or PC. On shared devices, clear download history after use.
6. Click **Try example** and then **Download all** to check the interface and ZIP. That example uses two direct public MP4s. Separately check a short public video you have permission to download on each platform you need.

See [Railway Dockerfiles](https://docs.railway.com/builds/dockerfiles) and [Railway networking](https://docs.railway.com/networking/public-networking).

## Working with scripts

Use regular paste to preserve hyperlinks. For example, if the words **Opening shot** contain a link, the proposed filename will be **Opening shot.mp4**. Duplicate names are numbered, and filename characters unavailable on Windows are cleaned. Paste plain Markdown in the form `[Opening shot](https://example.org/video.mp4)` if the source editor removes the hyperlink. A bare URL gets an editable default name.

Keep the browser tab open while preparing files. A batch can hold up to 450 MB. On iPhone, look under Files → Downloads. Tap the ZIP to extract. If the browser does not start a download automatically, tap the Save button. In a partially successful batch, saved files remain available while you retry failures.

## Platform limits

- Facebook public videos, watch links, Reels and share links are handled by the media server. If a share link fails, try the full video permalink. A silent original will remain silent.
- YouTube watch links, Shorts, embeds and youtu.be links are normalized to a single video. The server uses yt-dlp, Node.js and FFmpeg, choosing MP4 video and compatible audio using the 120 MB preference. Separate tracks are merged into an MP4. Playback and download availability can differ.
- Some cloud networks receive a YouTube 403 or a sign-in prompt even for public videos. Live testing during packaging succeeded for a Facebook video and a Reel. YouTube denied media transfer on the test network, so successful YouTube delivery remains unverified. Check on your deployment. ClipDock does not request account cookies, bypass access controls or download protected streams.
- X and TikTok retain their existing optional browser fallbacks. Settings lets you disable TikWM for TikTok and FxTwitter for X. Instagram, Pinterest, Reddit, Vimeo and direct video support depends on accessible source files. Reddit may return silent video.
- Only download media you own or have permission to save under the source platform's rules.

## Personal data and storage

The browser parses your script. It sends selected video URLs for processing and builds the finished ZIP locally. Local history stores up to 50 names and links in that browser. You can clear it in History. Facebook and YouTube downloads use a fresh temporary folder on the server which is removed after each request. Allow enough space for separate tracks and the merged output. Avoid links with personal credentials. The application permits two simultaneous server jobs and gives each job eight minutes. Your hosting provider may apply shorter timeouts.

## Optional local checks

If Docker is installed, run the following command in the project folder.

```sh
docker compose up --build
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) on the same computer. Use the hosted version for access from your phone.

For a manual installation, use Node.js 24 LTS, Python 3.11 or newer, and FFmpeg with ffprobe. Install requirements.txt in a virtual environment and activate it. Ensure yt-dlp, node, ffmpeg and ffprobe are on PATH. Run the following commands.

```sh
npm ci
npm run build
npm test
npm start
```

To check a real source on a running deployment, paste a link in the UI. If a terminal is available inside your deployment, the following optional test starts an isolated copy of the API on a temporary local port. Replace the placeholder with an authorized URL. It validates the resulting MP4 and discards it.

```sh
node server/check-live.mjs "YOUR_PUBLIC_VIDEO_URL"
```

The Docker build installs a current stable yt-dlp release and matching JavaScript components. If a platform changes, rebuild without the Docker layer cache to get updates. Check the [yt-dlp project](https://github.com/yt-dlp/yt-dlp) and [JavaScript runtime guide](https://github.com/yt-dlp/yt-dlp/wiki/EJS) for compatibility.

## Project files

- `app/page.tsx`, `app/art.tsx` and `app/globals.css` provide the interface.
- `lib/clips.ts`, `lib/platforms.ts` and `lib/files.ts` handle links, filenames, downloads and ZIPs.
- `server/index.mjs` handles the static site and API requests.
- `server/media.mjs` prepares public Facebook and YouTube videos and verifies the file with ffprobe.
- `app/api/video/route.ts` handles public media URLs and additional platforms.
- `public/OFL.txt` contains the license for the included DM Sans font.

## Auto-trim using timestamps

Paste rich text with a clickable range such as 0:14–0:26, or Markdown such as
[Opening 0:14–0:26](https://example.org/video.mp4). Use one range per link.
The same source can appear several times with different ranges. Exact duplicate
ranges are skipped. Single timestamps or links without ranges save the full video.
Times accept minutes:seconds or hours:minutes:seconds. Colons in filenames become hyphens.

The Vite build includes a lazy-loaded, single-thread FFmpeg WebAssembly worker.
The browser downloads the source first, then encodes each requested range as
H.264 MP4 with AAC when audio is present. Cuts are subject to frame timing.
Keep the page open. Large inputs and long cuts can exceed mobile memory or the
15-minute processing timeout per clip. A failed trim is marked in the queue.
Existing media access and batch size restrictions still apply.

For an existing deployment keep the existing server and routing configuration.
Build with npm ci and npm run build. Serve the complete dist directory, including
assets/*.wasm with application/wasm. A custom CSP must allow same-origin workers
and WebAssembly. The included Node server handles this automatically.

## News and other websites

Paste a public BBC, CNN or Al Jazeera article or individual video link. ClipDock tries one video per page using the publisher extractor. For multiple videos, use a specific video permalink. Live broadcasts, protected content, restricted regions and pages requiring login can fail.

For unlisted sites, paste HTTPS links and enable **Check other webpages**. This is off initially so reference links are not sent to the server automatically. Review the queue before downloading. The server reads up to 3 MiB of static HTML and checks up to four video candidates for one accessible MP4. It recognizes video/source elements, Open Graph video metadata, Twitter player streams and VideoObject contentUrl. It does not execute page scripts, open arbitrary iframes or sign in. Only public IPv4 HTTPS destinations on port 443 are permitted in this mode. Python 3 is already installed in the Docker image.

Use one linked time range per clip and leave auto-trimming enabled. The duration summary counts requested ranges before download. Full videos are timed when their metadata becomes available. Only use videos you are authorized to save.

To run the extra webpage tests, use `python3 tests/webpage_test.py`. The normal build and Node tests remain unchanged.

## Automatic quality

The target is 120,000,000 bytes per source video before trimming. The server uses server/quality.py for YouTube, Facebook and supported news publishers. It considers combined audio and video sizes, using reported sizes or estimates. If every known option is above target, the smallest known option wins. When no sizes are available, the server prefers low bitrate. X, TikTok and Vimeo use available variant metadata. Direct files and pages offering just one file keep their original quality. Final sizes may vary with estimates, merging and trimming. The existing 450 MB safety limits remain in effect.

Run python3 tests/quality_test.py to check the selection rules. The included Docker image already installs the Python dependencies. No additional environment variables are necessary.
