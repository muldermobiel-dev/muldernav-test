package nl.muldernav.test;

import java.util.Arrays;

/** Bounds and names for user-requested exports, independent of WebView. */
public final class ExportPolicy {
    public static final long MAX_BYTES=40L*1024*1024;
    public static final int CHUNK_BYTES=256*1024;
    public static boolean validSize(long value){return value>0&&value<=MAX_BYTES;}
    public static boolean validMime(String type){return Arrays.asList("text/csv","text/plain","video/webm","video/mp4","application/pdf").contains(type);}
    public static String filename(String value){
        if(value==null)return "MulderNav-export";
        String result=value.replaceAll("[^A-Za-z0-9._ -]","_").replaceAll("^[. ]+","");
        if(result.length()>100)result=result.substring(0,100);
        return result.isEmpty()?"MulderNav-export":result;
    }
    private ExportPolicy(){}
}
