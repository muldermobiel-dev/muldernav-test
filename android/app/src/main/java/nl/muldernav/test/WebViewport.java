package nl.muldernav.test;

import android.app.Activity;
import android.graphics.Insets;
import android.os.Build;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** Give the WebView its real usable viewport on Android's mandatory edge-to-edge windows. */
final class WebViewport {
    static FrameLayout attach(Activity activity,WebView web){
        FrameLayout root=new FrameLayout(activity);root.setBackgroundColor(0xff050d1c);
        root.addView(web,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        activity.setContentView(root);
        if(Build.VERSION.SDK_INT>=30){
            activity.getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view,insets)->{
                Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                Insets keyboard=insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(bars.left,bars.top,bars.right,Math.max(bars.bottom,keyboard.bottom));
                // Padding belongs to the container; do not let WebView apply the same bars a second time.
                return WindowInsets.CONSUMED;
            });
            root.requestApplyInsets();
        }
        return root;
    }
    private WebViewport(){}
}
