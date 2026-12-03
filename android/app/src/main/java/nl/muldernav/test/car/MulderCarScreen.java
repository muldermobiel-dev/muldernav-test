package nl.muldernav.test.car;

import android.Manifest;
import android.location.*;
import android.os.*;
import androidx.annotation.NonNull;
import androidx.car.app.*;
import androidx.car.app.model.*;
import androidx.car.app.navigation.*;
import androidx.car.app.navigation.model.*;
import androidx.core.graphics.drawable.IconCompat;
import androidx.lifecycle.*;
import org.json.*;
import java.time.ZonedDateTime;
import java.util.Arrays;
import java.util.Locale;

public final class MulderCarScreen extends Screen implements DefaultLifecycleObserver,LocationListener {
    private final CarState state;private final CarMapSurface map;private final NavigationManager navigation;private final Runnable observer=this::refresh;
    private final Handler handler=new Handler(Looper.getMainLooper());private boolean announced,closed;private long lastUi;private LocationManager locations;
    MulderCarScreen(CarContext context){
        super(context);state=CarState.get(context);map=new CarMapSurface(state);navigation=context.getCarService(NavigationManager.class);
        context.getCarService(AppManager.class).setSurfaceCallback(map);state.observe(observer);getLifecycle().addObserver(this);
        navigation.setNavigationManagerCallback(androidx.core.content.ContextCompat.getMainExecutor(context),new NavigationManagerCallback(){
            @Override public void onStopNavigation(){state.stop();}
            @Override public void onAutoDriveEnabled(){if(state.navigating){state.simulation=true;simulate();}}
        });
    }
    @Override public void onStart(@NonNull LifecycleOwner owner){state.connected=true;startPreviewLocation();refresh();}
    @Override public void onDestroy(@NonNull LifecycleOwner owner){closed=true;handler.removeCallbacksAndMessages(null);state.remove(observer);state.connected=false;state.stop();if(locations!=null)locations.removeUpdates(this);map.close();}
    private void startPreviewLocation(){
        if(!state.hasLocationPermission())return;locations=getCarContext().getSystemService(LocationManager.class);
        try{for(String p:Arrays.asList(LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER))if(locations.isProviderEnabled(p)){Location last=locations.getLastKnownLocation(p);if(last!=null)state.fix(last);locations.requestLocationUpdates(p,2000,3,this,Looper.getMainLooper());}}
        catch(SecurityException ignored){}
    }
    @Override public void onLocationChanged(@NonNull Location location){if(!state.navigating)state.fix(location);}
    @Override public void onProviderEnabled(@NonNull String provider){}
    @Override public void onProviderDisabled(@NonNull String provider){}
    @Override public void onStatusChanged(String provider,int status,Bundle extras){}
    private void refresh(){
        if(closed)return;
        if(state.navigating&&!announced){navigation.navigationStarted();announced=true;}
        if(!state.navigating&&announced){navigation.navigationEnded();announced=false;}
        if(state.navigating&&state.route!=null){
            Trip.Builder trip=new Trip.Builder().addDestination(new Destination.Builder().setName(state.route.label).build(),estimate());
            if(!state.rerouting)trip.addStep(step(),new TravelEstimate.Builder(distance(state.nextDistance()),ZonedDateTime.now().plusSeconds(Math.max(0,(long)(state.seconds()*state.nextDistance()/Math.max(1,state.remaining()))))).setRemainingTimeSeconds(Math.max(0,(long)(state.seconds()*state.nextDistance()/Math.max(1,state.remaining())))).build());
            else trip.setLoading(true);
            navigation.updateTrip(trip.build());
        }
        map.draw();long delay=Math.max(0,1000-(SystemClock.elapsedRealtime()-lastUi));handler.removeCallbacks(invalidateLater);handler.postDelayed(invalidateLater,delay);
    }
    private final Runnable invalidateLater=()->{if(!closed){lastUi=SystemClock.elapsedRealtime();invalidate();}};
    private static Distance distance(double meters){return meters>=1000?Distance.create(Math.round(meters/100)/10.0,Distance.UNIT_KILOMETERS):Distance.create(Math.max(0,Math.round(meters/10)*10),Distance.UNIT_METERS);}
    private TravelEstimate estimate(){return new TravelEstimate.Builder(distance(state.remaining()),ZonedDateTime.now().plusSeconds(state.seconds())).setRemainingTimeSeconds(state.seconds()).build();}
    private androidx.car.app.navigation.model.Step step(){
        CarState.Step s=state.currentStep();int type=s.type.equals("arrive")?Maneuver.TYPE_DESTINATION:s.modifier.contains("uturn")?Maneuver.TYPE_U_TURN_LEFT:s.modifier.contains("left")?Maneuver.TYPE_TURN_NORMAL_LEFT:s.modifier.contains("right")?Maneuver.TYPE_TURN_NORMAL_RIGHT:Maneuver.TYPE_STRAIGHT;
        return new androidx.car.app.navigation.model.Step.Builder((state.simulation?"DEMO · ":"")+s.cue).setManeuver(new Maneuver.Builder(type).build()).build();
    }
    @NonNull @Override public Template onGetTemplate(){
        if(state.navigating&&state.route!=null){
            ActionStrip actions=new ActionStrip.Builder().addAction(new Action.Builder().setTitle("Stop").setOnClickListener(state::stop).build()).addAction(new Action.Builder().setTitle(state.muted?"Spraak aan":"Stil").setOnClickListener(()->{state.muted=!state.muted;state.changed();}).build()).build();
            NavigationTemplate.Builder builder=new NavigationTemplate.Builder().setActionStrip(actions).setDestinationTravelEstimate(estimate());
            if(state.rerouting||state.location==null||state.offRoute>80)builder.setNavigationInfo(new MessageInfo.Builder(state.message).setText("Volg de verkeersborden").build());
            else builder.setNavigationInfo(new RoutingInfo.Builder().setCurrentStep(step(),distance(state.nextDistance())).build());
            return builder.build();
        }
        return previewForApi(getCarContext().getCarAppApiLevel());
    }
    Template previewForApi(int apiLevel){
        ItemList.Builder items=new ItemList.Builder();
        if(!state.hasLocationPermission())items.addItem(new Row.Builder().setTitle("Locatietoegang nodig").addText("Bevestig op je telefoon").setOnClickListener(()->getCarContext().requestPermissions(Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION),(approved,rejected)->{startPreviewLocation();state.changed();})).build());
        if(state.route!=null)items.addItem(new Row.Builder().setTitle("Start route").addText(state.route.label+" · "+String.format(Locale.forLanguageTag("nl-NL"),"%.1f km",state.route.total/1000)).setOnClickListener(state::start).build());
        items.addItem(new Row.Builder().setTitle("Zoek een bestemming").addText(state.message).setOnClickListener(()->getScreenManager().push(new DestinationSearch(getCarContext(),state))).build());
        JSONArray favorites=state.snapshot.optJSONArray("favorites");if(favorites!=null)for(int i=0;i<Math.min(3,favorites.length());i++){JSONObject p=favorites.optJSONObject(i);if(p==null)continue;items.addItem(new Row.Builder().setTitle(p.optString("name",p.optString("label","Favoriet"))).addText(p.optString("label")).setOnClickListener(()->state.choose(p)).build());}
        if(state.route==null&&(favorites==null||favorites.length()==0))items.addItem(new Row.Builder().setTitle("Jouw telefoon, jouw voorkeuren").addText("Stel voertuig en favorieten in via de app").build());
        ListTemplate list=new ListTemplate.Builder().setTitle("MulderNav").setHeaderAction(Action.APP_ICON).setSingleList(items.build()).build();
        // API 7 added the combined map/list. Older hosts still support the list and NavigationTemplate.
        if(apiLevel<7)return list;
        return new MapWithContentTemplate.Builder().setContentTemplate(list).setMapController(new MapController.Builder().setMapActionStrip(new ActionStrip.Builder().addAction(new Action.Builder().setIcon(new CarIcon.Builder(IconCompat.createWithResource(getCarContext(),android.R.drawable.ic_menu_zoom)).build()).setOnClickListener(map::zoom).build()).build()).build()).build();
    }
    private void simulate(){
        if(closed||!state.simulation||!state.navigating||state.route==null)return;
        double target=Math.min(state.route.total,state.progress+12);int i=0;while(i<state.route.points.length-2&&state.route.cumulative[i+1]<target)i++;double t=(target-state.route.cumulative[i])/Math.max(1,state.route.cumulative[i+1]-state.route.cumulative[i]);double[] a=state.route.points[i],b=state.route.points[i+1];
        Location fake=new Location("MulderNav DEMO");fake.setLongitude(a[0]+(b[0]-a[0])*t);fake.setLatitude(a[1]+(b[1]-a[1])*t);fake.setTime(System.currentTimeMillis());fake.setAccuracy(5);fake.setSpeed(12);state.fix(fake);if(target<state.route.total)handler.postDelayed(this::simulate,1000);else state.stop();
    }
    private static final class DestinationSearch extends Screen {
        private final CarState state;private JSONArray results=new JSONArray();private String error="Typ een plaats of adres";private boolean loading;private int request;private final Handler handler=new Handler(Looper.getMainLooper());
        DestinationSearch(CarContext context,CarState state){super(context);this.state=state;getLifecycle().addObserver(new DefaultLifecycleObserver(){@Override public void onDestroy(@NonNull LifecycleOwner owner){request++;handler.removeCallbacksAndMessages(null);}});}
        private void search(String q){int seq=++request;handler.removeCallbacksAndMessages(null);if(q.trim().length()<3){results=new JSONArray();loading=false;invalidate();return;}loading=true;invalidate();handler.postDelayed(()->NativeApi.search(q,(data,failure)->{if(seq!=request)return;loading=false;error=failure;results=data==null?new JSONArray():data.optJSONArray("items");if(results==null)results=new JSONArray();invalidate();}),600);}
        @NonNull @Override public Template onGetTemplate(){ItemList.Builder list=new ItemList.Builder();if(results.length()==0)list.setNoItemsMessage(error==null?"Geen adressen gevonden":error);for(int i=0;i<Math.min(6,results.length());i++){JSONObject p=results.optJSONObject(i);if(p!=null)list.addItem(new Row.Builder().setTitle(p.optString("label")).setOnClickListener(()->{state.choose(p);getScreenManager().pop();}).build());}SearchTemplate.Builder builder=new SearchTemplate.Builder(new SearchTemplate.SearchCallback(){@Override public void onSearchTextChanged(@NonNull String text){search(text);}@Override public void onSearchSubmitted(@NonNull String text){search(text);}}).setHeaderAction(Action.BACK).setSearchHint("Waar wil je heen?").setLoading(loading);if(!loading)builder.setItemList(list.build());return builder.build();}
    }
}
