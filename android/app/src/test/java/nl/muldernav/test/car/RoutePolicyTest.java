package nl.muldernav.test.car;

import org.json.JSONObject;
import org.junit.Test;
import static org.junit.Assert.*;

public class RoutePolicyTest {
    private static final long NOW=1796342400000L;
    private JSONObject snapshot() throws Exception {
        return new JSONObject("{\"type\":\"truck\",\"profile\":{\"type\":\"truck\",\"height\":4,\"width\":2.55,\"length\":16.5,\"mass\":40,\"axle\":10,\"avoid\":[\"ferry\"]},\"avoid\":[]}");
    }
    private JSONObject route() throws Exception {
        JSONObject profile=new JSONObject(snapshot().getJSONObject("profile").toString());
        return new JSONObject().put("routePolicy",new JSONObject().put("revision","2026-12-04.1").put("checkedAt",NOW).put("type","truck").put("profile",profile).put("avoid",profile.getJSONArray("avoid")));
    }
    @Test public void acceptsFreshRouteForTheActualTruckAndFerryPreference() throws Exception {
        assertTrue(RoutePolicy.accepts(route(),snapshot(),NOW));
    }
    @Test public void cachedAndOldRoutesRequireRecalculation() throws Exception {
        assertFalse(RoutePolicy.accepts(new JSONObject(),snapshot(),NOW));
        assertFalse(RoutePolicy.accepts(route(),snapshot(),NOW+1800001));
        JSONObject old=route();old.getJSONObject("routePolicy").put("revision","2026-12-03.1");
        assertFalse(RoutePolicy.accepts(old,snapshot(),NOW));
    }
    @Test public void changedVehicleOrDisabledFerryCannotReuseAnotherPreview() throws Exception {
        JSONObject changed=snapshot();changed.getJSONObject("profile").put("mass",44);
        assertFalse(RoutePolicy.accepts(route(),changed,NOW));
        JSONObject ferry=route();ferry.getJSONObject("routePolicy").put("avoid",new org.json.JSONArray());
        assertFalse(RoutePolicy.accepts(ferry,snapshot(),NOW));
        JSONObject car=snapshot().put("type","car");
        assertFalse(RoutePolicy.accepts(route(),car,NOW));
    }
}
