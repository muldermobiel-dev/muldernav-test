package nl.muldernav.test.car;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.location.Location;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** App-private state shared by the trusted web bridge and the projected car session. */
public final class CarState {
    private static CarState instance;
    public final Context app;
    public JSONObject snapshot=new JSONObject();
    public Route route;
    public Location location;
    public boolean connected,navigating,muted,rerouting,simulation;
    public String message="Kies een bestemming";
    public double progress,offRoute;
    public int stepIndex=1;
    private long generation=0;
    private String routeOrigin=nl.muldernav.test.AppServer.PREVIOUS_ORIGIN;
    private final List<Runnable> listeners=new ArrayList<>();
    public static synchronized CarState get(Context context){if(instance==null)instance=new CarState(context.getApplicationContext());return instance;}
    private CarState(Context context){app=context;nl.muldernav.test.AppServer.initialize(app);try{snapshot=new JSONObject(app.getSharedPreferences("car",0).getString("snapshot","{}"));loadPreview();}catch(Exception ignored){}}
    public void observe(Runnable r){listeners.add(r);}
    public void remove(Runnable r){listeners.remove(r);}
    public void changed(){for(Runnable r:new ArrayList<>(listeners))r.run();}
    public void sync(String value){
        if(value==null||value.length()>2000000)return;
        try{
            JSONObject next=new JSONObject(value);if(next.optInt("schema")!=1||!"sync".equals(next.optString("kind")))return;
            if(!snapshot.optString("account","guest").equals(next.optString("account","guest"))){stop();route=null;}
            snapshot=next;app.getSharedPreferences("car",0).edit().putString("snapshot",value).apply();
            if(!navigating)loadPreview();changed();
        }catch(Exception ignored){}
    }
    private void loadPreview(){try{JSONObject raw=snapshot.optJSONObject("route");route=raw==null?null:new Route(raw,snapshot.optJSONObject("destination"));routeOrigin=snapshot.optString("serverOrigin",nl.muldernav.test.AppServer.PREVIOUS_ORIGIN);}catch(Exception ignored){route=null;}}
    public boolean hasLocationPermission(){return app.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED||app.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION)==PackageManager.PERMISSION_GRANTED;}
    public void start(){
        message="Server controleren…";changed();
        long startRequest=++generation;
        nl.muldernav.test.AppServer.resolve(app,()->new android.os.Handler(android.os.Looper.getMainLooper()).post(()->{if(startRequest==generation)startNow();}));
    }
    private void startNow(){
        if(route==null){message="Bereken eerst een route";changed();return;}
        if(!hasLocationPermission()){message="Geef MulderNav op je telefoon locatietoegang";changed();return;}
        if(!routeOrigin.equals(nl.muldernav.test.AppServer.origin())||!RoutePolicy.accepts(route.raw,snapshot,System.currentTimeMillis())){
            JSONObject destination=route.destination;route=null;
            if(location!=null)calculate(destination,true);
            else{message="Bereken de route opnieuw met je huidige voertuig op je telefoon";changed();}
            return;
        }
        progress=0;stepIndex=1;offRoute=0;simulation=false;navigating=true;muted=!snapshot.optBoolean("voice",true);message="GPS zoeken…";
        try{app.startForegroundService(new Intent(app,NavigationService.class));}catch(Exception e){navigating=false;message="Open eerst MulderNav op je telefoon";}
        changed();
    }
    public void stop(){generation++;navigating=false;simulation=false;rerouting=false;app.stopService(new Intent(app,NavigationService.class));message="Navigatie gestopt";changed();}
    public void choose(JSONObject destination){
        if(location==null){message="Wacht op GPS of start de route op je telefoon";changed();return;}
        calculate(destination,false);
    }
    public void calculate(JSONObject destination,boolean continueNavigation){
        if(location==null||rerouting)return;
        String type=snapshot.optString("type","car");
        if(!Arrays.asList("car","motor","moped","truck","bus","van","camper","trailer").contains(type)){message="Kies op je telefoon een ondersteund wegvoertuig";changed();return;}
        try{
            JSONObject body=new JSONObject().put("a",new JSONArray(new double[]{location.getLongitude(),location.getLatitude()})).put("b",destination.getJSONArray("coords")).put("type",type);
            JSONObject profile=snapshot.optJSONObject("profile");body.put("profile",profile==null?new JSONObject().put("type",type):new JSONObject(profile.toString()).put("type",type));
            body.put("avoid",snapshot.optJSONArray("avoid"));body.put("via",continueNavigation?snapshot.optJSONArray("via"):new JSONArray());
            rerouting=true;message="Route berekenen…";changed();String endpoint="car".equals(type)?"basic-route":"navigation-route";long request=++generation;
            NativeApi.request("/api/"+endpoint,body,(data,error)->{
                if(request!=generation)return;rerouting=false;
                if(error!=null){message=error;changed();return;}
                try{route=new Route(data.getJSONArray("routes").getJSONObject(0),destination);routeOrigin=nl.muldernav.test.AppServer.origin();progress=0;stepIndex=1;message="Route klaar";changed();}catch(Exception e){message="Geen bruikbare route ontvangen";changed();}
            });
        }catch(Exception e){message="Ongeldige bestemming";changed();}
    }
    public void fix(Location fix){
        if(System.currentTimeMillis()-fix.getTime()>15000)return;location=fix;
        if(!navigating||route==null){changed();return;}
        if(!fix.hasAccuracy()||fix.getAccuracy()>60){message="GPS onnauwkeurig · volg de weg";changed();return;}
        RouteProgress.Match match=RouteProgress.match(route.points,route.cumulative,new double[]{fix.getLongitude(),fix.getLatitude()},progress,progress==0);
        offRoute=match.offRoute;if(offRoute<Math.max(40,fix.getAccuracy()*2))progress=Math.max(progress-15,match.along);
        while(stepIndex<route.steps.size()-1&&route.steps.get(stepIndex).along+18<progress)stepIndex++;
        JSONArray via=snapshot.optJSONArray("via");if(via!=null&&via.length()>0){try{JSONArray p=via.getJSONArray(0);if(RouteProgress.distance(new double[]{fix.getLongitude(),fix.getLatitude()},new double[]{p.getDouble(0),p.getDouble(1)})<45)via.remove(0);}catch(Exception ignored){}}
        message=offRoute>80?"Buiten route · route controleren":currentStep().cue;changed();
    }
    public Step currentStep(){if(route==null||route.steps.isEmpty())return new Step("Volg de weg","straight","",0);return route.steps.get(Math.min(stepIndex,route.steps.size()-1));}
    public double nextDistance(){return Math.max(0,currentStep().along-progress);}
    public double remaining(){return route==null?0:Math.max(0,route.total-progress);}
    public long seconds(){return route==null?0:Math.max(0,Math.round(route.duration*(remaining()/Math.max(1,route.total))));}
    public static final class Step {
        public final String cue,type,modifier;public final double along;
        Step(String cue,String type,String modifier,double along){this.cue=cue;this.type=type;this.modifier=modifier;this.along=along;}
    }
    public static final class Route {
        public final double[][] points;public final double[] cumulative;public final List<Step> steps=new ArrayList<>();public final double total,duration;public final String label;public final JSONObject destination,raw;
        public Route(JSONObject raw,JSONObject dest)throws Exception{
            this.raw=raw;
            JSONArray coordinates=raw.getJSONObject("geometry").getJSONArray("coordinates");if(coordinates.length()<2||coordinates.length()>50000)throw new Exception("Route te groot");points=new double[coordinates.length()][2];
            for(int i=0;i<points.length;i++){JSONArray c=coordinates.getJSONArray(i);double x=c.getDouble(0),y=c.getDouble(1);if(!Double.isFinite(x)||!Double.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90)throw new Exception("Ongeldige route");points[i]=new double[]{x,y};}
            cumulative=RouteProgress.cumulative(points);total=cumulative[cumulative.length-1];duration=raw.optDouble("duration",0);if(!Double.isFinite(duration)||duration<0)throw new Exception("Ongeldige reistijd");
            destination=dest==null?new JSONObject().put("label","Bestemming").put("coords",new JSONArray(points[points.length-1])):dest;label=destination.optString("label","Bestemming");
            JSONArray legs=raw.getJSONArray("legs");double along=0;
            for(int l=0;l<legs.length();l++){JSONArray items=legs.getJSONObject(l).getJSONArray("steps");for(int i=0;i<items.length();i++){JSONObject item=items.getJSONObject(i),m=item.optJSONObject("maneuver");if(m==null)continue;String type=m.optString("type"),modifier=m.optString("modifier");if(type.equals("arrive")&&l<legs.length()-1)type="via";String road=item.optString("name",item.optString("ref"));String cue=cue(type,modifier,m.optInt("exit",0),road);steps.add(new Step(cue,type,modifier,Math.min(total,along)));along+=Math.max(0,item.optDouble("distance",0));}}
            if(steps.isEmpty())steps.add(new Step("Volg de route","straight","",0));
        }
        private static String cue(String type,String mod,int exit,String road){
            String action=type.equals("arrive")?"Bestemming":type.equals("via")?"Tussenstop":type.contains("roundabout")||type.contains("rotary")?"Rotonde"+(exit>0?", afslag "+exit:""):type.equals("off ramp")?"Neem de afrit":mod.contains("uturn")?"Keer om":mod.contains("left")?"Sla linksaf":mod.contains("right")?"Sla rechtsaf":"Rij rechtdoor";
            return action+(!road.trim().isEmpty()&&!Arrays.asList("arrive","via").contains(type)?" · "+road:"");
        }
    }
}
