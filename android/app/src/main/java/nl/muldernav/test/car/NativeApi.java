package nl.muldernav.test.car;

import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class NativeApi {
    private static final ExecutorService IO=Executors.newFixedThreadPool(2);
    private static final Handler MAIN=new Handler(Looper.getMainLooper());
    public interface Result{void done(JSONObject data,String error);}
    public static void request(String path,JSONObject body,Result callback){
        nl.muldernav.test.AppServer.prepare(()->requestNow(path,body,callback));
    }
    private static void requestNow(String path,JSONObject body,Result callback){
        String origin=nl.muldernav.test.AppServer.origin();
        String cookie=CookieManager.getInstance().getCookie(origin);
        IO.execute(()->{
            JSONObject result=null;String error=null;HttpURLConnection connection=null;
            try{
                if(!path.startsWith("/api/"))throw new Exception("Ongeldig verzoek");
                connection=(HttpURLConnection)new URL(nl.muldernav.test.AppServer.apiUrl(origin,path)).openConnection();
                connection.setConnectTimeout(15000);connection.setReadTimeout(30000);connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("User-Agent","MulderNavAndroid/"+nl.muldernav.test.BuildConfig.VERSION_NAME);
                if(cookie!=null)connection.setRequestProperty("Cookie",cookie);
                if(body!=null){connection.setRequestMethod("POST");connection.setDoOutput(true);connection.setRequestProperty("Content-Type","application/json");try(var out=connection.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));}}
                int code=connection.getResponseCode();var stream=code>=200&&code<300?connection.getInputStream():connection.getErrorStream();
                if(stream==null)throw new Exception("Verbinding mislukt ("+code+")");
                byte[] bytes;try(stream;var buffer=new java.io.ByteArrayOutputStream()){byte[] chunk=new byte[8192];int count,total=0;while((count=stream.read(chunk))!=-1){total+=count;if(total>4000000)throw new Exception("Antwoord te groot");buffer.write(chunk,0,count);}bytes=buffer.toByteArray();}
                result=new JSONObject(new String(bytes,StandardCharsets.UTF_8));
                if(code<200||code>=300)throw new Exception(result.optString("error","Verbinding mislukt ("+code+")"));
            }catch(Exception ex){error=ex.getMessage()==null?"Geen verbinding":ex.getMessage();}
            finally{if(connection!=null)connection.disconnect();}
            JSONObject data=result;String failure=error;MAIN.post(()->callback.done(data,failure));
        });
    }
    public static void search(String q,Result callback){request("/api/mobility/search?q="+encode(q),null,callback);}
    private static String encode(String value){try{return URLEncoder.encode(value,"UTF-8");}catch(Exception ex){return "";}}
    private NativeApi(){}
}
