"""Find the first direct public MP4 on a static HTTPS page."""
import http.client
import ipaddress
import json
import socket
import ssl
import sys
from html.parser import HTMLParser
from urllib.parse import urlsplit, urljoin

LIMIT = 450 * 1024 * 1024


def checked(url):
    u = urlsplit(url)
    if (u.scheme != 'https' or not u.hostname or '.' not in u.hostname or
            u.username is not None or u.password is not None or u.port not in (None, 443)
            or len(url) > 6000 or '\\' in url or '%' in u.hostname or
            u.hostname.rstrip('.').endswith(('.internal', '.local', '.localhost', '.lan'))):
        raise ValueError('Unsupported address')
    return u


def public_ip(address):
    ip = ipaddress.ip_address(address)
    return (ip.version == 4 and ip.is_global and not ip.is_multicast
            and not ip.is_reserved and address != '168.63.129.16'
            and not address.startswith('192.0.0.'))


class PublicHTTPS(http.client.HTTPSConnection):
    def connect(self):
        # Resolve once per hop and connect only to the checked numeric address.
        answers = socket.getaddrinfo(self.host, 443, socket.AF_INET, socket.SOCK_STREAM)
        if not answers or not all(public_ip(a[4][0]) for a in answers):
            raise ValueError('Non-public destination')
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(20)
            sock.connect(answers[0][4])
            self.sock = ssl.create_default_context().wrap_socket(sock, server_hostname=self.host)


def fetch(url):
    for _ in range(5):
        u = checked(url)
        conn = PublicHTTPS(u.hostname, 443, timeout=20)
        try:
            conn.request('GET', (u.path or '/') + ('?' + u.query if u.query else ''),
                         headers={'User-Agent': 'ClipDock/1.0', 'Connection': 'close'})
            response = conn.getresponse()
            if response.status in (301, 302, 303, 307, 308) and response.getheader('Location'):
                url = urljoin(url, response.getheader('Location'))
                response.close()
                continue
            if response.status != 200:
                response.close()
                raise ValueError('Unavailable')
            return url, response
        finally:
            conn.close()
    raise ValueError('Too many redirects')


class Videos(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources = []
        self.in_video = self.in_json = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'video':
            self.in_video = True
        if tag == 'script':
            self.in_json = a.get('type') == 'application/ld+json'
        if tag == 'video' or (tag == 'source' and self.in_video):
            self.add(a.get('src') or a.get('data-src'))
        if tag == 'meta' and (a.get('property') or a.get('name') or '').lower() in (
                'og:video', 'og:video:url', 'og:video:secure_url', 'twitter:player:stream'):
            self.add(a.get('content'))

    def add(self, src):
        if isinstance(src, str) and src and len(self.sources) < 40:
            self.sources.append(src.strip())

    def handle_endtag(self, tag):
        if tag == 'video':
            self.in_video = False
        if tag == 'script':
            self.in_json = False

    def handle_data(self, text):
        if self.in_json:
            try:
                queue = [json.loads(text)]
                while queue:
                    v = queue.pop()
                    if isinstance(v, dict):
                        if v.get('@type') == 'VideoObject':
                            self.add(v.get('contentUrl'))
                        queue.extend(v.values())
                    elif isinstance(v, list):
                        queue.extend(v)
            except (ValueError, RecursionError):
                pass


def save(response):
    if response.headers.get_content_type() not in ('video/mp4', 'video/x-m4v', 'application/octet-stream'):
        return False
    expected = int(response.getheader('Content-Length', '0'))
    if expected > LIMIT:
        raise OverflowError
    prefix = response.read(32)
    if prefix[4:8] != b'ftyp':
        return False
    size = len(prefix)
    with open('media.mp4', 'wb') as output:
        output.write(prefix)
        while data := response.read(128 * 1024):
            size += len(data)
            if size > LIMIT:
                raise OverflowError
            output.write(data)
    return size > 32 and (not expected or size == expected)


def download(url):
    base, response = fetch(url)
    with response:
        if save(response):
            return
        if response.headers.get_content_type() not in ('text/html', 'application/xhtml+xml'):
            raise ValueError
        parser = Videos()
        parser.feed(response.read(3 * 1024 * 1024).decode('utf-8', 'replace'))
    for source in list(dict.fromkeys(parser.sources))[:4]:
        try:
            _, response = fetch(urljoin(base, source))
            with response:
                if save(response):
                    return
        except (ValueError, OSError, http.client.HTTPException):
            continue
    raise ValueError


if __name__ == '__main__':
    try:
        download(sys.argv[1])
    except OverflowError:
        sys.exit('File too large')
    except Exception:
        sys.exit('No accessible public MP4 on this page')
