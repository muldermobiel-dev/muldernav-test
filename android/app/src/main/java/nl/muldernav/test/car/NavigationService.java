package nl.muldernav.test.car;

import android.app.*;
import android.content.Intent;
import android.location.*;
import android.media.AudioAttributes;
import android.os.*;
import android.speech.tts.TextToSpeech;
import java.util.Locale;
import nl.muldernav.test.MainActivity;
import nl.muldernav.test.R;

/** User-started foreground location, used only while native car navigation is active. */
public final class NavigationService extends Service implements LocationListener {
    private CarState state;private LocationManager locations;private TextToSpeech speech;private boolean speechReady;
    private int spokenStep=-1,spokenBand=-1;private long offSince,lastReroute;private CarState.Route lastRoute;
    private static final int NOTIFICATION=70;
    @Override public void onCreate(){
        super.onCreate();state=CarState.get(this);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("navigation","Actieve navigatie",NotificationManager.IMPORTANCE_LOW));
        startForeground(NOTIFICATION,notification());
        speech=new TextToSpeech(this,status->{if(status==TextToSpeech.SUCCESS){speechReady=speech.setLanguage(Locale.forLanguageTag("nl-NL"))>=0;speech.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());}});
        locations=getSystemService(LocationManager.class);
        if(!state.hasLocationPermission()){state.navigating=false;stopSelf();return;}
        try{for(String provider:new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER})if(locations.isProviderEnabled(provider))locations.requestLocationUpdates(provider,1000,2,this,Looper.getMainLooper());}
        catch(SecurityException ex){state.message="Locatietoegang ontbreekt";state.navigating=false;stopSelf();}
    }
    private Notification notification(){
        PendingIntent open=PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop=PendingIntent.getService(this,1,new Intent(this,NavigationService.class).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this,"navigation").setSmallIcon(R.drawable.nav_icon).setContentTitle("MulderNav · navigatie actief").setContentText(state.route==null?"GPS zoeken…":state.route.label).setContentIntent(open).setOngoing(true).addAction(new Notification.Action.Builder(null,"Stop navigatie",stop).build()).build();
    }
    @Override public int onStartCommand(Intent intent,int flags,int startId){if(intent!=null&&"STOP".equals(intent.getAction())){state.stop();stopSelf();}return START_NOT_STICKY;}
    @Override public void onLocationChanged(Location location){
        if(!state.navigating){stopSelf();return;}
        if(state.simulation)return;
        state.fix(location);if(state.route==null||!location.hasAccuracy()||location.getAccuracy()>60)return;
        if(lastRoute!=state.route){lastRoute=state.route;spokenStep=-1;spokenBand=-1;}
        long now=System.currentTimeMillis();
        if(state.offRoute>Math.max(80,location.getAccuracy()*2)){if(offSince==0)offSince=now;if(now-offSince>8000&&now-lastReroute>20000&&!state.rerouting){lastReroute=now;state.calculate(state.route.destination,true);}return;}offSince=0;
        int band=state.nextDistance()<35?0:state.nextDistance()<300?1:2;
        if(!state.muted&&speechReady&&(state.stepIndex!=spokenStep||band<spokenBand)){
            String prefix=state.nextDistance()<25?"Nu: ":"Over "+(state.nextDistance()>1000?String.format(Locale.forLanguageTag("nl-NL"),"%.1f kilometer",state.nextDistance()/1000):Math.max(10,Math.round(state.nextDistance()/10)*10)+" meter")+", ";
            speech.speak(prefix+state.currentStep().cue,TextToSpeech.QUEUE_FLUSH,null,"car-"+state.stepIndex+"-"+band);spokenStep=state.stepIndex;spokenBand=band;
        }
        if(state.remaining()<30&&RouteProgress.distance(new double[]{location.getLongitude(),location.getLatitude()},state.route.points[state.route.points.length-1])<35){if(speechReady&&!state.muted)speech.speak("Je hebt je bestemming bereikt.",TextToSpeech.QUEUE_FLUSH,null,"arrive");new Handler(Looper.getMainLooper()).postDelayed(()->{if(state.navigating&&state.remaining()<30)state.stop();},5000);}
    }
    @Override public void onProviderEnabled(String provider){}
    @Override public void onProviderDisabled(String provider){state.message="GPS niet beschikbaar";state.changed();}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    @Override public void onDestroy(){if(locations!=null)locations.removeUpdates(this);if(speech!=null){speech.stop();speech.shutdown();}state.navigating=false;state.changed();stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy();}
    @Override public IBinder onBind(Intent intent){return null;}
}
