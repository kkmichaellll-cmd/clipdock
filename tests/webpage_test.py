import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from email.message import Message
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
import webpage


class Response(io.BytesIO):
    def __init__(self, body, mime):
        super().__init__(body)
        self.headers = Message()
        self.headers['Content-Type'] = mime

    def getheader(self, key, default):
        return self.headers.get(key, default)


class TestPages(unittest.TestCase):
    def test_network_limits(self):
        for addr in ['127.0.0.1','10.0.0.4','169.254.169.254','192.168.1.1','224.1.1.1','100.64.1.1','168.63.129.16','::1']:
            self.assertFalse(webpage.public_ip(addr))
        for url in ['http://example.org/video','file:///tmp/a','https://site.example:4000/','https://user:password@site.example/']:
            with self.assertRaises(ValueError):
                webpage.checked(url)

    def test_sources(self):
        p = webpage.Videos()
        p.feed('<meta property="og:video" content="/a.mp4"><video><source src="/b.mp4"></video>'
               '<script type="application/ld+json">{"@type":"VideoObject","contentUrl":"/c.mp4"}</script>')
        self.assertEqual(p.sources, ['/a.mp4','/b.mp4','/c.mp4'])

    def test_save(self):
        page='https://example.org/article'
        data=Path(os.environ['TEST_MP4']).read_bytes() if 'TEST_MP4' in os.environ else b'0000ftypisom'+bytes(100)
        with tempfile.TemporaryDirectory() as folder, patch.object(webpage,'fetch') as fetch:
            previous=os.getcwd()
            try:
                os.chdir(folder)
                fetch.side_effect=[(page,Response(b'<video src="/file.mp4"></video>','text/html')),
                    (page,Response(data,'video/mp4'))]
                webpage.download(page)
                self.assertEqual(Path('media.mp4').read_bytes(),data)
                fetch.assert_called_with('https://example.org/file.mp4')
                fetch.side_effect=[(page,Response(b'<p>No video</p>','text/html'))]
                with self.assertRaises(ValueError):
                    webpage.download(page)
            finally:
                os.chdir(previous)

if __name__=='__main__':
    unittest.main()
