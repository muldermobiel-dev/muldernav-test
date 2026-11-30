package nl.muldernav.test.car;
import org.junit.Test;
import static org.junit.Assert.*;

public class RouteProgressTest {
    @Test public void projectsOntoTheSegmentAndMeasuresRemainingDistance(){
        double[][] points={{5,52},{5.01,52},{5.02,52}};double[] c=RouteProgress.cumulative(points);
        RouteProgress.Match match=RouteProgress.match(points,c,new double[]{5.005,52},0,true);
        assertEquals(c[1]/2,match.along,1);assertEquals(0,match.offRoute,.1);
        assertTrue(c[2]-match.along>1000);
    }
    @Test public void anOffRouteFixIsNotMistakenForForwardProgress(){
        double[][] points={{5,52},{5.01,52}};double[] c=RouteProgress.cumulative(points);
        RouteProgress.Match match=RouteProgress.match(points,c,new double[]{5.005,52.003},100,false);
        assertTrue(match.offRoute>300);assertTrue(match.offRoute<400);
    }
    @Test public void aCrossingDoesNotJumpToTheEndOfALoop(){
        double[][] points={{5,52},{5.01,52},{5.01,52.02},{5,52.02},{5,52},{5.001,52}};double[] c=RouteProgress.cumulative(points);
        RouteProgress.Match match=RouteProgress.match(points,c,new double[]{5.0005,52},20,false);
        assertEquals(0,match.segment);assertTrue(match.along<100);
    }
}
