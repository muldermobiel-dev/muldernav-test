package nl.muldernav.test.car;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.location.Location;
import androidx.car.app.CarAppService;
import androidx.car.app.model.ListTemplate;
import androidx.car.app.navigation.model.MapWithContentTemplate;
import androidx.car.app.navigation.model.NavigationTemplate;
import androidx.car.app.testing.TestCarContext;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import java.util.List;
import static org.junit.Assert.*;

/** Checks the merged app discovery declaration and builds the real host templates. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class CarDiscoveryTest {
    @Test public void mergedAppIsDiscoverableAsANavigationService() throws Exception {
        Context app=RuntimeEnvironment.getApplication();
        Intent query=new Intent(CarAppService.SERVICE_INTERFACE).addCategory("androidx.car.app.category.NAVIGATION").setPackage(app.getPackageName());
        List<ResolveInfo> matches=app.getPackageManager().queryIntentServices(query,PackageManager.GET_META_DATA);
        assertEquals(1,matches.size());assertTrue(matches.get(0).serviceInfo.exported);
        assertEquals(MulderCarService.class.getName(),matches.get(0).serviceInfo.name);
        android.os.Bundle metadata=app.getPackageManager().getApplicationInfo(app.getPackageName(),PackageManager.GET_META_DATA).metaData;
        assertEquals(1,metadata.getInt("androidx.car.app.minCarApiLevel"));
        assertTrue(metadata.getInt("com.google.android.gms.car.application")!=0);
        assertEquals(PackageManager.PERMISSION_GRANTED,app.getPackageManager().checkPermission("androidx.car.app.ACCESS_SURFACE",app.getPackageName()));
    }
    @Test public void previewBuildsForOldAndCurrentCarHosts() {
        TestCarContext context=TestCarContext.createCarContext(RuntimeEnvironment.getApplication());
        CarState state=CarState.get(context);state.navigating=false;state.route=null;state.snapshot=new JSONObject();
        MulderCarScreen screen=new MulderCarScreen(context);
        try {assertTrue(screen.previewForApi(1) instanceof ListTemplate);assertTrue(screen.previewForApi(7) instanceof MapWithContentTemplate);}
        finally {screen.onDestroy(screen);}
    }
    @Test public void activeRouteBuildsTheNativeNavigationTemplate() throws Exception {
        TestCarContext context=TestCarContext.createCarContext(RuntimeEnvironment.getApplication());CarState state=CarState.get(context);
        state.route=new CarState.Route(new JSONObject("{\"duration\":60,\"geometry\":{\"type\":\"LineString\",\"coordinates\":[[5.11,52.09],[5.111,52.09]]},\"legs\":[{\"steps\":[{\"distance\":68,\"name\":\"Testweg\",\"maneuver\":{\"type\":\"depart\"}},{\"distance\":0,\"maneuver\":{\"type\":\"arrive\"}}]}]}"),null);
        state.location=new Location("test");state.navigating=true;state.progress=0;state.offRoute=0;
        MulderCarScreen screen=new MulderCarScreen(context);
        try {assertTrue(screen.onGetTemplate() instanceof NavigationTemplate);}
        finally {screen.onDestroy(screen);}
    }
}
