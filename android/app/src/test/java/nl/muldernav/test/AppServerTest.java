package nl.muldernav.test;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class AppServerTest {
    @Test public void onlyTheConfiguredPhpDatabaseCanActivateOwnHosting() throws Exception {
        JSONObject health=new JSONObject().put("app","MulderNav").put("runtime","php").put("database",true).put("installed",true).put("origin",AppServer.ORIGIN);
        assertTrue(AppServer.ready(health));health.put("runtime","node");assertFalse(AppServer.ready(health));health.put("runtime","php").put("database",false);assertFalse(AppServer.ready(health));health.put("database",true).put("origin","https://other.example");assertFalse(AppServer.ready(health));
    }
    @Test public void phoneAndCarUseThePhpFrontControllerAndPreserveSearchParameters(){
        String actual=AppServer.apiUrl(AppServer.ORIGIN,"/api/mobility/search?q=Valeriaan%20IJsselstein");
        android.net.Uri url=android.net.Uri.parse(actual);
        assertEquals("/api/index.php",url.getPath());assertEquals("mobility/search",url.getQueryParameter("route"));assertEquals("Valeriaan IJsselstein",url.getQueryParameter("q"));
        assertEquals(AppServer.PREVIOUS_ORIGIN+"/api/basic-route",AppServer.apiUrl(AppServer.PREVIOUS_ORIGIN,"/api/basic-route"));
    }
    @Test public void requestsCannotChangeTheConfiguredDestination(){
        try{AppServer.apiUrl("https://other.example","/api/health");fail();}catch(IllegalArgumentException expected){}
        try{AppServer.apiUrl(AppServer.ORIGIN,"https://other.example/api/health");fail();}catch(IllegalArgumentException expected){}
    }
}
