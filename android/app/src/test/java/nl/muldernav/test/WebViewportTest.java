package nl.muldernav.test;

import android.app.Activity;
import android.graphics.Insets;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34)
public class WebViewportTest {
    private WindowInsets insets(Insets bars,Insets cutout,int keyboard){
        return new WindowInsets.Builder().setInsets(WindowInsets.Type.systemBars(),bars).setVisible(WindowInsets.Type.systemBars(),true)
            .setInsets(WindowInsets.Type.displayCutout(),cutout).setVisible(WindowInsets.Type.displayCutout(),true)
            .setInsets(WindowInsets.Type.ime(),Insets.of(0,0,0,keyboard)).setVisible(WindowInsets.Type.ime(),keyboard>0).build();
    }
    private void layout(FrameLayout root,int width,int height){root.measure(View.MeasureSpec.makeMeasureSpec(width,View.MeasureSpec.EXACTLY),View.MeasureSpec.makeMeasureSpec(height,View.MeasureSpec.EXACTLY));root.layout(0,0,width,height);}
    @Test public void mapViewportReservesStatusBarNavigationBarAndLandscapeCutout(){
        // Use a normal View for container layout: Robolectric's WebView provider does not measure rendered web content.
        Activity activity=Robolectric.buildActivity(Activity.class).setup().get();View web=new View(activity);FrameLayout root=WebViewport.attach(activity,web);
        try{
            root.dispatchApplyWindowInsets(insets(Insets.of(0,80,0,100),Insets.NONE,0));layout(root,1080,2400);
            assertEquals(80,web.getTop());assertEquals(2300,web.getBottom());assertEquals(2220,web.getHeight());
            root.dispatchApplyWindowInsets(insets(Insets.of(0,0,100,0),Insets.of(60,0,0,0),0));layout(root,2400,1080);
            assertEquals(60,web.getLeft());assertEquals(2300,web.getRight());assertEquals(1080,web.getHeight());
        }finally{activity.finish();}
    }
    @Test public void keyboardUsesOneBottomInsetAndRestoresTheWholeMapWhenClosed(){
        Activity activity=Robolectric.buildActivity(Activity.class).setup().get();View web=new View(activity);FrameLayout root=WebViewport.attach(activity,web);
        try{
            Insets bars=Insets.of(0,80,0,100);
            root.dispatchApplyWindowInsets(insets(bars,Insets.NONE,900));layout(root,1080,2400);
            assertEquals(900,root.getPaddingBottom());assertEquals(1420,web.getHeight());
            root.dispatchApplyWindowInsets(insets(bars,Insets.NONE,0));layout(root,1080,2400);
            assertEquals(100,root.getPaddingBottom());assertEquals(2220,web.getHeight());
        }finally{activity.finish();}
    }
}
