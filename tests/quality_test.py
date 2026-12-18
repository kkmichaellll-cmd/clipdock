import sys
from pathlib import Path
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'server'))
from quality import choose, TARGET


def video(h, mb, mute=False):
    return dict(height=h,filesize=mb*1000000,ext='mp4',vcodec='avc1',acodec='none' if mute else 'aac')


class Quality(unittest.TestCase):
    def test_highest_fitting(self):
        options=[video(1080,250),video(720,145),video(480,95),video(360,60)]
        self.assertEqual(choose(options)[0]['height'],480)
        self.assertEqual(choose([video(1080,120),video(720,66)])[0]['height'],1080)

    def test_all_large(self):
        options=[video(480,165),video(1080,300),video(720,130)]
        self.assertEqual(choose(options)[0]['height'],720)
        self.assertEqual(choose([video(1080,230)])[0]['filesize'],230000000)

    def test_combined(self):
        audio=dict(ext='m4a',acodec='aac',vcodec='none',filesize_approx=10000000)
        a=video(1080,115,True)
        b=video(720,110,True)
        self.assertEqual(choose([a,b,audio]),(b,audio))
        self.assertEqual(choose([a,audio,video(360,123)])[0]['height'],360)
        self.assertEqual(choose([a,video(360,150)])[0]['height'],360)

    def test_unknown_and_protected(self):
        self.assertEqual(choose([video(1080,0),video(720,90)])[0]['height'],720)
        self.assertEqual(choose([video(1080,0),video(360,0)])[0]['height'],360)
        self.assertIsNone(choose([dict(video(720,65),has_drm=True)]))

if __name__=='__main__':
    unittest.main()
