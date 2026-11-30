package nl.muldernav.test;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.SoundPool;

/** Local, short cinematic effect. The trusted page controls mute and replay. */
final class IntroSound {
    private final SoundPool pool;
    private int sound,stream;
    private boolean ready,pending,closed;
    IntroSound(Context context) {
        pool=new SoundPool.Builder().setMaxStreams(1).setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build();
        pool.setOnLoadCompleteListener((p,id,status)->{if(closed)return;ready=status==0;if(ready&&pending)play();});
        sound=pool.load(context,R.raw.intro,1);
    }
    String play(){if(closed)return "unavailable";if(!ready){pending=true;return "queued";}pending=false;if(stream!=0)pool.stop(stream);stream=pool.play(sound,1f,1f,1,0,1f);return stream==0?"unavailable":"playing";}
    void stop(){pending=false;if(stream!=0)pool.stop(stream);stream=0;}
    void close(){if(closed)return;stop();closed=true;pool.release();}
}
