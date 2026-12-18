"""Choose one compatible MP4 before downloading any media."""
import sys

TARGET = 120_000_000


def size(fmt):
    return fmt.get('filesize') or fmt.get('filesize_approx') or 0


def choose(formats):
    # yt-dlp supplies formats sorted from lowest to highest preference.
    usable = [f for f in formats if not f.get('has_drm')]
    audio = [f for f in usable if f.get('ext') in ('m4a', 'mp4') and
             f.get('vcodec') == 'none' and f.get('acodec') != 'none']
    candidates = []
    silent = []
    for i, video in enumerate(usable):
        if video.get('ext') != 'mp4' or video.get('vcodec') == 'none':
            continue
        if video.get('acodec') != 'none':
            tracks = [None]
        elif audio:
            tracks = audio
        else:
            silent.append((i, video))
            continue
        for j, track in enumerate(tracks):
            total = size(video)
            if track is not None:
                total = total + size(track) if total and size(track) else 0
            quality = (video.get('height') or 0, video.get('width') or 0,
                       video.get('fps') or 0, i, j)
            candidates.append((total, quality, video, track))
    if not candidates:
        candidates = [(size(v), (v.get('height') or 0, i), v, None) for i, v in silent]
    if not candidates:
        return None
    sized = [c for c in candidates if c[0] > 0]
    within = [c for c in sized if c[0] <= TARGET]
    if within:
        best = max(within, key=lambda c: c[1])
    elif sized:
        smallest = min(c[0] for c in sized)
        best = max((c for c in sized if c[0] == smallest), key=lambda c: c[1])
    else:
        # Metadata has no reliable size. Prefer the lightest known bitrate.
        best = min(candidates, key=lambda c: (c[2].get('tbr') or float('inf'),
                                              c[2].get('height') or float('inf')))
    return best[2], best[3]


def install(ydl):
    merge = ydl.build_format_selector('bv+ba')

    def selector(ctx):
        selected = choose(ctx['formats'])
        if not selected:
            return
        video, audio = selected
        if audio is None:
            yield video
        else:
            yield from merge(dict(ctx, formats=[video, audio], incomplete_formats=False))

    ydl.format_selector = selector


if __name__ == '__main__':
    from yt_dlp import YoutubeDL, parse_options
    options = parse_options(sys.argv[1:])
    with YoutubeDL(options.ydl_opts) as ydl:
        install(ydl)
        sys.exit(ydl.download(options.urls))
