package nl.muldernav.test.car;

import org.json.JSONArray;
import org.json.JSONObject;

/** A cached preview must have a recent server check for the current vehicle. */
final class RoutePolicy {
    static boolean accepts(JSONObject route,JSONObject snapshot,long now){
        if(route==null||snapshot==null)return false;
        JSONObject check=route.optJSONObject("routePolicy"),profile=snapshot.optJSONObject("profile");
        if(check==null||profile==null||check.optString("revision").compareTo("2026-12-04.1")<0)return false;
        long checked=check.optLong("checkedAt",0);
        if(checked>now+60000||now-checked>=1800000)return false;
        String type=snapshot.optString("type","car");
        JSONObject checkedProfile=check.optJSONObject("profile");
        if(checkedProfile==null||!type.equals(checkedProfile.optString("type"))||!type.equals(check.optString("type"))||!type.equals(profile.optString("type","car")))return false;
        if(profile.optBoolean("adr")!=checkedProfile.optBoolean("adr"))return false;
        for(String key:new String[]{"height","width","length","mass","axle"})if(profile.optDouble(key,0)!=checkedProfile.optDouble(key,0))return false;
        JSONArray checkedAvoid=check.optJSONArray("avoid");
        for(JSONArray avoid:new JSONArray[]{profile.optJSONArray("avoid"),snapshot.optJSONArray("avoid")}){
            if(avoid==null)continue;
            for(int i=0;i<avoid.length();i++){
                boolean found=false;
                if(checkedAvoid!=null)for(int j=0;j<checkedAvoid.length();j++)if(avoid.optString(i).equals(checkedAvoid.optString(j)))found=true;
                if(!found)return false;
            }
        }
        return true;
    }
}
