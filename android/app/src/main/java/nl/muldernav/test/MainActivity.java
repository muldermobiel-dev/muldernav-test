package nl.muldernav.test;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintJob;
import android.print.PrintManager;
import android.speech.tts.TextToSpeech;
import android.view.WindowManager;
import android.webkit.*;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.car.app.connection.CarConnection;
import androidx.lifecycle.Observer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;
import nl.muldernav.test.car.CarState;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final java.util.Set<String> BRIDGE_ORIGINS=new java.util.HashSet<>(Arrays.asList(AppServer.ORIGIN,AppServer.PREVIOUS_ORIGIN));
    private static final int REQUEST_LOCATION=8,REQUEST_WEB_LOCATION=7,REQUEST_MEDIA=9,REQUEST_FILE=170;
    private TextToSpeech tts;
    private boolean ttsReady,destroyed;
    private WebView web,printView;
    private PrintJob printJob;
    private IntroSound intro;
    private WebFileExporter exporter;
    private GeolocationPermissions.Callback locationPending;
    private String locationOrigin;
    private PermissionRequest mediaPending;
    private ValueCallback<Uri[]> filePending;
    private CarState car;
    private Runnable carObserver;
    private CarConnection carConnection;
    private Observer<Integer> connectionObserver;
    private boolean projected;
    private android.window.OnBackInvokedCallback backCallback;

    private boolean trusted(Uri uri){return AppServer.trusted(uri);}
    private boolean allowed(String permission){return checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;}
    private boolean hasLocation(){return allowed(Manifest.permission.ACCESS_FINE_LOCATION)||allowed(Manifest.permission.ACCESS_COARSE_LOCATION);}
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xff050d1c);getWindow().setNavigationBarColor(0xff050d1c);
        web=new WebView(this);web.setBackgroundColor(0xff050d1c);WebViewport.attach(this,web);
        if(android.os.Build.VERSION.SDK_INT>=33){backCallback=this::handleBack;getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,backCallback);}
        CookieManager.getInstance().setAcceptCookie(true);
        intro=new IntroSound(this);exporter=new WebFileExporter(this);
        car=CarState.get(this);carObserver=()->runOnUiThread(()->{if(!destroyed&&web!=null&&trusted(Uri.parse(web.getUrl()==null?"":web.getUrl())))web.evaluateJavascript("window.MulderCarStatus&&window.MulderCarStatus("+carStatus()+")",null);});car.observe(carObserver);
        carConnection=new CarConnection(this);connectionObserver=type->{projected=type!=null&&type==CarConnection.CONNECTION_TYPE_PROJECTION;carObserver.run();};carConnection.getType().observeForever(connectionObserver);
        tts=new TextToSpeech(this,status->{if(status==TextToSpeech.SUCCESS){ttsReady=tts.setLanguage(Locale.forLanguageTag("nl-NL"))>=0;tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());}});
        if(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)){
            WebViewCompat.addWebMessageListener(web,"MulderNavSpeech",BRIDGE_ORIGINS,(view,message,source,isMain,reply)->{
                if(!isMain||!trusted(source))return;String value=message.getData();runOnUiThread(()->{if("STOP".equals(value)){tts.stop();reply.postMessage("stopped");return;}if(car.navigating)return;if(!ttsReady){reply.postMessage("unavailable");return;}if(value!=null&&value.length()<=500){int result=tts.speak(value,TextToSpeech.QUEUE_FLUSH,null,"nav-"+System.nanoTime());reply.postMessage(result==TextToSpeech.SUCCESS?"queued":"error");}});
            });
            WebViewCompat.addWebMessageListener(web,"MulderNavCar",BRIDGE_ORIGINS,(view,message,source,isMain,reply)->{if(isMain&&trusted(source))runOnUiThread(()->{car.sync(message.getData());reply.postMessage(carStatus());});});
            WebViewCompat.addWebMessageListener(web,"MulderNavIntro",BRIDGE_ORIGINS,(view,message,source,isMain,reply)->{if(isMain&&trusted(source))runOnUiThread(()->{String value=message.getData();if("play".equals(value))reply.postMessage(intro.play());else if("stop".equals(value))intro.stop();});});
            WebViewCompat.addWebMessageListener(web,"MulderNavDevice",BRIDGE_ORIGINS,(view,message,source,isMain,reply)->{if(isMain&&trusted(source))runOnUiThread(()->handleDevice(message.getData(),reply));});
        }
        WebSettings settings=web.getSettings();settings.setJavaScriptEnabled(true);settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUserAgentString(settings.getUserAgentString()+" MulderNavAndroid/4");settings.setDomStorageEnabled(true);settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(true);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView view,String url){if(trusted(Uri.parse(url))){carObserver.run();view.evaluateJavascript("window.MulderCarSync&&window.MulderCarSync()",null);}}
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
                Uri uri=request.getUrl();if(trusted(uri))return false;
                if(request.hasGesture()&&Arrays.asList("https","tel","mailto").contains(uri.getScheme()))try{startActivity(new Intent("tel".equals(uri.getScheme())?Intent.ACTION_DIAL:Intent.ACTION_VIEW,uri));}catch(Exception ignored){}
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest request){runOnUiThread(()->requestMedia(request));}
            @Override public void onPermissionRequestCanceled(PermissionRequest request){if(mediaPending==request)mediaPending=null;}
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl())))return false;
                if(filePending!=null)filePending.onReceiveValue(null);filePending=callback;
                try{startActivityForResult(params.createIntent(),REQUEST_FILE);return true;}catch(Exception ex){filePending=null;callback.onReceiveValue(null);return true;}
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
                if(!trusted(Uri.parse(origin))){callback.invoke(origin,false,false);return;}
                if(hasLocation()){callback.invoke(origin,true,false);return;}
                if(locationPending!=null)locationPending.invoke(locationOrigin,false,false);
                locationPending=callback;locationOrigin=origin;requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},REQUEST_WEB_LOCATION);
            }
        });
        AppServer.resolve(this,()->runOnUiThread(()->{if(destroyed)return;if(hasLocation())web.loadUrl(AppServer.origin()+"/");else requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},REQUEST_LOCATION);}));
    }
    private void requestMedia(PermissionRequest request){
        if(!trusted(request.getOrigin())){request.deny();return;}
        ArrayList<String> missing=new ArrayList<>();
        for(String resource:request.getResources()){
            String permission=PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)?Manifest.permission.CAMERA:PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)?Manifest.permission.RECORD_AUDIO:null;
            if(permission==null){request.deny();return;}if(!allowed(permission)&&!missing.contains(permission))missing.add(permission);
        }
        if(missing.isEmpty()){grantMedia(request);return;}
        if(mediaPending!=null)mediaPending.deny();mediaPending=request;requestPermissions(missing.toArray(new String[0]),REQUEST_MEDIA);
    }
    private void grantMedia(PermissionRequest request){
        ArrayList<String> grants=new ArrayList<>();for(String r:request.getResources())if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)&&allowed(Manifest.permission.CAMERA)||PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)&&allowed(Manifest.permission.RECORD_AUDIO))grants.add(r);
        if(grants.isEmpty())request.deny();else request.grant(grants.toArray(new String[0]));
    }
    private String carStatus(){
        try{
            String installer=android.os.Build.VERSION.SDK_INT>=30?getPackageManager().getInstallSourceInfo(getPackageName()).getInstallingPackageName():getPackageManager().getInstallerPackageName(getPackageName());
            return new JSONObject().put("platform","Android Auto").put("connected",car.connected).put("projected",projected).put("navigating",car.navigating).put("installSource",installer==null?"":installer).put("playInstalled","com.android.vending".equals(installer)).put("version",BuildConfig.VERSION_NAME).put("serverOrigin",AppServer.origin()).put("ownHosting",AppServer.ORIGIN.equals(AppServer.origin())).toString();
        }catch(Exception ex){return "{}";}
    }
    private void reply(JavaScriptReplyProxy proxy,String id,JSONObject value,String error){
        if(destroyed)return;try{JSONObject result=new JSONObject().put("id",id).put("ok",error==null);if(value!=null)result.put("data",value);if(error!=null)result.put("error",error);proxy.postMessage(result.toString());}catch(Exception ignored){}
    }
    private void handleDevice(String message,JavaScriptReplyProxy proxy){
        String id="";try{
            if(message==null||message.length()>400000)throw new IllegalArgumentException("Het verzoek is te groot.");
            JSONObject request=new JSONObject(message);id=request.optString("id");if(id.length()>100)return;
            switch(request.optString("action")){
                case "capabilities":reply(proxy,id,new JSONObject().put("microphone",true).put("filePicker",true).put("exports",true).put("printing",true).put("introAudio",true).put("version",BuildConfig.VERSION_NAME),null);return;
                case "export-begin":String key=exporter.begin(request.optString("name"),request.optString("mime"),request.optLong("size"));reply(proxy,id,new JSONObject().put("key",key),null);return;
                case "export-part":exporter.append(request.optString("key"),request.optInt("part",-1),request.optString("base64"));reply(proxy,id,new JSONObject(),null);return;
                case "export-finish":final String responseId=id;exporter.finish(request.optString("key"),error->reply(proxy,responseId,new JSONObject(),error));return;
                case "export-cancel":exporter.cancel();reply(proxy,id,new JSONObject(),null);return;
                case "print":printDocument(request.optString("title","MulderNav"),request.optString("html"));reply(proxy,id,new JSONObject(),null);return;
                default:throw new IllegalArgumentException("Onbekende app-functie.");
            }
        }catch(Exception ex){reply(proxy,id,null,ex.getMessage()==null?"De app-functie is niet beschikbaar.":ex.getMessage());}
    }
    private void printDocument(String title,String html){
        if(html.isEmpty()||html.length()>350000)throw new IllegalArgumentException("Dit overzicht is te groot om af te drukken.");
        if(printJob!=null&&!printJob.isCompleted()&&!printJob.isCancelled()&&!printJob.isFailed())throw new IllegalStateException("Rond eerst de vorige afdruk af.");
        if(printView!=null)printView.destroy();printView=new WebView(this);WebSettings settings=printView.getSettings();settings.setJavaScriptEnabled(false);settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);settings.setBlockNetworkLoads(true);
        printView.setWebViewClient(new WebViewClient(){@Override public void onPageFinished(WebView view,String url){if(destroyed)return;PrintManager manager=(PrintManager)getSystemService(PRINT_SERVICE);printJob=manager.print(ExportPolicy.filename(title),view.createPrintDocumentAdapter("MulderNav"),new PrintAttributes.Builder().build());}});
        printView.loadDataWithBaseURL(null,html,"text/html","UTF-8",null);
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results){
        super.onRequestPermissionsResult(code,permissions,results);
        if(code==REQUEST_MEDIA&&mediaPending!=null){grantMedia(mediaPending);mediaPending=null;return;}
        if(code==REQUEST_LOCATION){web.loadUrl(AppServer.origin()+"/");return;}
        if(code==REQUEST_WEB_LOCATION&&locationPending!=null){locationPending.invoke(locationOrigin,hasLocation(),false);locationPending=null;}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==WebFileExporter.REQUEST_SAVE){exporter.result(result,data);return;}
        if(request==REQUEST_FILE&&filePending!=null){Uri[] parsed=WebChromeClient.FileChooserParams.parseResult(result,data);ArrayList<Uri> valid=new ArrayList<>();if(parsed!=null)for(Uri uri:parsed)if(uri!=null&&"content".equals(uri.getScheme())&&valid.size()<16)valid.add(uri);filePending.onReceiveValue(valid.isEmpty()?null:valid.toArray(new Uri[0]));filePending=null;}
    }
    @Override protected void onPause(){CookieManager.getInstance().flush();if(intro!=null)intro.stop();if(web!=null)web.onPause();super.onPause();}
    @Override protected void onResume(){super.onResume();if(web!=null)web.onResume();}
    @Override protected void onDestroy(){
        destroyed=true;if(car!=null&&carObserver!=null)car.remove(carObserver);if(mediaPending!=null)mediaPending.deny();if(filePending!=null)filePending.onReceiveValue(null);
        if(carConnection!=null&&connectionObserver!=null)carConnection.getType().removeObserver(connectionObserver);
        if(android.os.Build.VERSION.SDK_INT>=33&&backCallback!=null)getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
        if(exporter!=null)exporter.close();if(intro!=null)intro.close();if(tts!=null){tts.stop();tts.shutdown();}if(printView!=null)printView.destroy();if(web!=null){web.destroy();web=null;}super.onDestroy();
    }
    @Override public void onBackPressed(){handleBack();}
    private void leaveActivity(){if(isTaskRoot())moveTaskToBack(true);else finish();}
    private void handleBack(){
        if(web==null){leaveActivity();return;}
        web.evaluateJavascript("(()=>{const m=window.MulderMobility;if(m?.dialog.open){m.close();return true;}const ds=document.querySelectorAll('dialog[open]');if(ds.length){ds[ds.length-1].close();return true;}return false;})()",handled->{if(destroyed||"true".equals(handled))return;if(web.canGoBack())web.goBack();else leaveActivity();});
    }
}
