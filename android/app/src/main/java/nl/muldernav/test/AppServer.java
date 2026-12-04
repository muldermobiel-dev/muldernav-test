package nl.muldernav.test;

import android.content.Context;
import android.net.Uri;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;

/** Switch once the owner's PHP installation is healthy; never switch back afterwards. */
public final class AppServer {
    public static final String ORIGIN="https://nav.eetbijmulders.nl";
    public static final String PREVIOUS_ORIGIN="https://muldernav-test.onrender.com";
    private static volatile String current=PREVIOUS_ORIGIN;
    private static boolean resolving;
    private static boolean resolved;
    private static Context application;
    private static final java.util.List<Runnable> waiters=new java.util.ArrayList<>();
    public static String origin(){return current;}
    public static synchronized void initialize(Context context){
        application=context.getApplicationContext();
        if(context.getSharedPreferences("server",0).getBoolean("ownHosting",false))current=ORIGIN;
    }
    public static boolean trusted(Uri uri){
        return uri!=null&&"https".equals(uri.getScheme())&&Uri.parse(current).getHost().equalsIgnoreCase(uri.getHost())&&(uri.getPort()==-1||uri.getPort()==443)&&uri.getUserInfo()==null;
    }
    public static String apiUrl(String origin,String path){
        if(!path.startsWith("/api/"))throw new IllegalArgumentException("Ongeldig verzoek");
        if(!ORIGIN.equals(origin)&&!PREVIOUS_ORIGIN.equals(origin))throw new IllegalArgumentException("Ongeldige server");
        if(PREVIOUS_ORIGIN.equals(origin))return origin+path;
        Uri original=Uri.parse(origin+path);
        return original.buildUpon().path("/api/index.php").appendQueryParameter("route",original.getPath().substring(5)).build().toString();
    }
    static boolean ready(JSONObject health){
        return "MulderNav".equals(health.optString("app"))&&"php".equals(health.optString("runtime"))&&health.optBoolean("database")&&health.optBoolean("installed")&&ORIGIN.equals(health.optString("origin"));
    }
    public static void resolve(Context context,Runnable complete){
        initialize(context);
        synchronized(AppServer.class){if(ORIGIN.equals(current)||resolved){complete.run();return;}waiters.add(complete);if(resolving)return;resolving=true;}
        new Thread(()->{
            HttpURLConnection connection=null;
            try{
                connection=(HttpURLConnection)new URL(apiUrl(ORIGIN,"/api/health")).openConnection();
                connection.setConnectTimeout(3500);connection.setReadTimeout(4500);connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Accept","application/json");connection.setRequestProperty("User-Agent","MulderNavAndroid/"+BuildConfig.VERSION_NAME);
                if(connection.getResponseCode()==200){
                    byte[] data;try(var stream=connection.getInputStream();var buffer=new java.io.ByteArrayOutputStream()){
                        byte[] chunk=new byte[1024];int count;
                        while((count=stream.read(chunk))!=-1){if(buffer.size()+count>8192)throw new java.io.IOException("Antwoord te groot");buffer.write(chunk,0,count);}data=buffer.toByteArray();
                    }
                    if(data.length<=8192&&ready(new JSONObject(new String(data,java.nio.charset.StandardCharsets.UTF_8)))){
                        current=ORIGIN;context.getSharedPreferences("server",0).edit().putBoolean("ownHosting",true).apply();
                    }
                }
            }catch(Exception ignored){}
            finally{
                if(connection!=null)connection.disconnect();java.util.List<Runnable> callbacks;
                synchronized(AppServer.class){resolving=false;resolved=true;callbacks=new java.util.ArrayList<>(waiters);waiters.clear();}
                android.os.Handler main=new android.os.Handler(android.os.Looper.getMainLooper());for(Runnable callback:callbacks)main.post(callback);
            }
        },"MulderNav-server-check").start();
    }
    public static void prepare(Runnable action){Context context;synchronized(AppServer.class){context=application;}if(context==null){action.run();return;}resolve(context,action);}
    private AppServer(){}
}
