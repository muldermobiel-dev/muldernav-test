package nl.muldernav.test.car;

import android.graphics.*;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.view.Surface;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native canvas map for Android Auto. Fetches only visible OSM tiles, with a disk cache. */
final class CarMapSurface implements SurfaceCallback {
    private final CarState state;private Surface surface;private Rect visible=new Rect();private int width,height,zoom=16;
    private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final LruCache<String,Bitmap> tiles=new LruCache<>(96);
    private final Set<String> loading=new HashSet<>();private final ExecutorService io=Executors.newFixedThreadPool(2);
    private final Handler main=new Handler(Looper.getMainLooper());private boolean closed;
    CarMapSurface(CarState state){this.state=state;}
    @Override public void onSurfaceAvailable(SurfaceContainer container){if(surface!=null&&surface!=container.getSurface())surface.release();surface=container.getSurface();width=container.getWidth();height=container.getHeight();draw();}
    @Override public void onSurfaceDestroyed(SurfaceContainer container){if(surface!=null){surface.release();surface=null;}}
    @Override public void onVisibleAreaChanged(Rect area){visible=new Rect(area);draw();}
    @Override public void onStableAreaChanged(Rect area){if(visible.isEmpty())visible=new Rect(area);draw();}
    @Override public void onScale(float x,float y,float factor){if(factor>1.1)zoom=Math.min(18,zoom+1);else if(factor<.9)zoom=Math.max(12,zoom-1);draw();}
    void zoom(){zoom=zoom>=18?14:zoom+1;draw();}
    void close(){closed=true;io.shutdownNow();if(surface!=null){surface.release();surface=null;}}
    private double[] world(double lon,double lat){double scale=256*Math.pow(2,zoom),s=Math.sin(Math.max(-85.0511,Math.min(85.0511,lat))*Math.PI/180);return new double[]{(lon+180)/360*scale,(.5-Math.log((1+s)/(1-s))/(4*Math.PI))*scale};}
    void draw(){
        if(closed||surface==null||!surface.isValid())return;Canvas canvas=null;
        try{
            canvas=surface.lockCanvas(null);canvas.drawColor(Color.rgb(219,228,228));
            Rect area=visible.isEmpty()?new Rect(width/2,0,width,height):visible;
            double lon=5.12,lat=52.09;
            if(state.location!=null){lon=state.location.getLongitude();lat=state.location.getLatitude();}
            else if(state.route!=null){lon=state.route.points[0][0];lat=state.route.points[0][1];}
            double[] center=world(lon,lat);double dx=area.exactCenterX()-center[0],dy=area.exactCenterY()-center[1];
            int minX=(int)Math.floor(-dx/256),maxX=(int)Math.floor((width-dx)/256),minY=(int)Math.floor(-dy/256),maxY=(int)Math.floor((height-dy)/256),n=1<<zoom;
            for(int y=minY;y<=maxY;y++)for(int x=minX;x<=maxX;x++){
                if(y<0||y>=n)continue;String key=zoom+"/"+Math.floorMod(x,n)+"/"+y;Bitmap tile=tiles.get(key);
                if(tile!=null)canvas.drawBitmap(tile,null,new RectF((float)(x*256+dx),(float)(y*256+dy),(float)((x+1)*256+dx),(float)((y+1)*256+dy)),paint);else fetch(key);
            }
            if(state.route!=null){Path route=new Path();boolean first=true;for(double[] p:state.route.points){double[] w=world(p[0],p[1]);if(first){route.moveTo((float)(w[0]+dx),(float)(w[1]+dy));first=false;}else route.lineTo((float)(w[0]+dx),(float)(w[1]+dy));}paint.setStyle(Paint.Style.STROKE);paint.setStrokeJoin(Paint.Join.ROUND);paint.setStrokeCap(Paint.Cap.ROUND);paint.setColor(Color.WHITE);paint.setStrokeWidth(15);canvas.drawPath(route,paint);paint.setStrokeWidth(9);paint.setColor(Color.rgb(30,119,247));canvas.drawPath(route,paint);paint.setStyle(Paint.Style.FILL);}
            if(state.location!=null){float x=area.exactCenterX(),y=area.exactCenterY();paint.setColor(Color.WHITE);canvas.drawCircle(x,y,18,paint);paint.setColor(Color.rgb(20,101,242));canvas.drawCircle(x,y,12,paint);}
            paint.setTypeface(Typeface.create("sans-serif",Typeface.BOLD));paint.setTextSize(21);String label=state.simulation?"DEMO · geen echte GPS":"© OpenStreetMap contributors";float length=paint.measureText(label);float x=Math.max(area.left+8,area.right-length-14),y=area.bottom-12;paint.setColor(0xeefafafa);canvas.drawRoundRect(x-8,y-25,x+length+8,y+7,6,6,paint);paint.setColor(Color.rgb(26,42,54));canvas.drawText(label,x,y,paint);
        }catch(Exception ignored){}finally{if(canvas!=null&&surface!=null)try{surface.unlockCanvasAndPost(canvas);}catch(Exception ignored){}}
    }
    private void fetch(String key){
        if(closed||loading.contains(key))return;loading.add(key);
        io.execute(()->{
            Bitmap bitmap=null;HttpURLConnection connection=null;
            try{
                File folder=new File(state.app.getCacheDir(),"car-map");folder.mkdirs();File file=new File(folder,key.replace('/','_')+".png"),expiry=new File(folder,file.getName()+".expiry");long until=0;
                if(expiry.isFile())try{until=Long.parseLong(new String(java.nio.file.Files.readAllBytes(expiry.toPath())).trim());}catch(Exception ignored){}
                if(file.isFile()&&System.currentTimeMillis()<until)bitmap=BitmapFactory.decodeFile(file.getPath());
                if(bitmap==null){
                    connection=(HttpURLConnection)new URL("https://tile.openstreetmap.org/"+key+".png").openConnection();connection.setConnectTimeout(8000);connection.setReadTimeout(8000);connection.setRequestProperty("User-Agent","MulderNav/0.70 (https://muldernav-test.onrender.com; Android Auto test)");
                    if(file.isFile())connection.setIfModifiedSince(file.lastModified());int status=connection.getResponseCode();
                    if(status==304)bitmap=BitmapFactory.decodeFile(file.getPath());
                    else if(status==200){try(InputStream in=connection.getInputStream();FileOutputStream out=new FileOutputStream(file)){byte[] b=new byte[8192];int count,total=0;while((count=in.read(b))!=-1){total+=count;if(total>1000000)throw new IOException("Tile size");out.write(b,0,count);}}bitmap=BitmapFactory.decodeFile(file.getPath());}
                    long age=7*86400000L;String control=connection.getHeaderField("Cache-Control");if(control!=null){java.util.regex.Matcher m=java.util.regex.Pattern.compile("max-age=(\\d+)").matcher(control);if(m.find())age=Long.parseLong(m.group(1))*1000;}
                    if(bitmap!=null)try(FileWriter writer=new FileWriter(expiry)){writer.write(Long.toString(System.currentTimeMillis()+age));}
                    // Bound local cache, without downloading or prefetching tiles in advance.
                    File[] files=folder.listFiles((dir,name)->name.endsWith(".png"));if(files!=null&&files.length>320){java.util.Arrays.sort(files,java.util.Comparator.comparingLong(File::lastModified));for(int i=0;i<files.length-300;i++){new File(folder,files[i].getName()+".expiry").delete();files[i].delete();}}
                }
            }catch(Exception ignored){}finally{if(connection!=null)connection.disconnect();}
            Bitmap ready=bitmap;main.post(()->{loading.remove(key);if(ready!=null&&!closed){tiles.put(key,ready);draw();}});
        });
    }
}
