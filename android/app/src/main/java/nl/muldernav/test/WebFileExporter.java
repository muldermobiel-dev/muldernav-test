package nl.muldernav.test;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;

/** Streams local web blobs to a private temporary file, then the Android save picker. */
final class WebFileExporter {
    static final int REQUEST_SAVE=171;
    private final Activity activity;
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private File file;
    private FileOutputStream stream;
    private String key,name,mime;
    private long expected,written;
    private int nextPart;
    private boolean choosing,copying,closed;
    private Consumer<String> callback;
    WebFileExporter(Activity activity){this.activity=activity;}
    String begin(String name,String mime,long size)throws IOException{
        if(choosing||copying)throw new IOException("Rond het opslaan van het vorige bestand eerst af.");
        cancel();if(closed||!ExportPolicy.validSize(size)||!ExportPolicy.validMime(mime))throw new IOException("Dit bestandstype of formaat wordt niet ondersteund.");
        this.name=ExportPolicy.filename(name);this.mime=mime;expected=size;written=0;nextPart=0;key=UUID.randomUUID().toString();
        file=File.createTempFile("muldernav-export-",".tmp",activity.getCacheDir());stream=new FileOutputStream(file);return key;
    }
    void append(String id,int part,String encoded)throws IOException{
        if(closed||stream==null||!key.equals(id)||part!=nextPart||encoded==null||encoded.length()>360000)throw new IOException("De bestandsoverdracht is onderbroken.");
        byte[] bytes;try{bytes=Base64.decode(encoded,Base64.NO_WRAP);}catch(IllegalArgumentException ex){throw new IOException("Ongeldige bestandsgegevens.");}
        if(bytes.length>ExportPolicy.CHUNK_BYTES||written+bytes.length>expected)throw new IOException("Het bestand is groter dan verwacht.");
        stream.write(bytes);written+=bytes.length;nextPart++;
    }
    void finish(String id,Consumer<String> completion)throws IOException{
        if(stream==null||!key.equals(id)||written!=expected)throw new IOException("Het bestand is nog niet volledig overgezet.");
        stream.close();stream=null;choosing=true;callback=completion;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime).putExtra(Intent.EXTRA_TITLE,name);
        try{activity.startActivityForResult(intent,REQUEST_SAVE);}catch(Exception ex){cancel();throw new IOException("Geen app beschikbaar om het bestand op te slaan.");}
    }
    void result(int result,Intent data){
        if(!choosing)return;choosing=false;
        Uri destination=data==null?null:data.getData();
        if(result!=Activity.RESULT_OK||destination==null||!"content".equals(destination.getScheme())){complete("Opslaan geannuleerd.");return;}
        File source=file;copying=true;
        io.execute(()->{String error=null;try(InputStream input=new FileInputStream(source);OutputStream output=activity.getContentResolver().openOutputStream(destination,"w")){
            if(output==null)throw new IOException();byte[] buffer=new byte[65536];int count;while((count=input.read(buffer))!=-1)output.write(buffer,0,count);
        }catch(Exception ex){error="Het bestand kon niet worden opgeslagen.";}finally{source.delete();}
            final String message=error;activity.runOnUiThread(()->{copying=false;complete(message);});
        });
    }
    private void complete(String error){Consumer<String> done=callback;callback=null;cancel();if(!closed&&done!=null)done.accept(error);}
    void cancel(){if(copying)return;choosing=false;if(stream!=null)try{stream.close();}catch(IOException ignored){}stream=null;if(file!=null)file.delete();file=null;key=null;written=0;}
    void close(){closed=true;callback=null;if(!copying)cancel();io.shutdown();}
}
